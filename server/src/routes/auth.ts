import express from 'express';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt, { type Secret, type SignOptions } from 'jsonwebtoken';
import { sendVendorSignupNotificationToManagers } from '../lib/emailService';
import { rateLimitMiddleware } from '../lib/rateLimiter';

const router = express.Router();
const prisma = new PrismaClient();

// Helper function to get client IP and user agent
const getClientInfo = (req: express.Request) => {
  const ip = req.ip || 
    req.socket.remoteAddress || 
    (req.headers['x-forwarded-for'] as string)?.split(',')[0] || 
    'unknown';
  const userAgent = req.headers['user-agent'] || 'unknown';
  return { ip, userAgent };
};

// Helper function to log access attempt
const logAccessAttempt = async (
  userId: string | null,
  emailAttempted: string | null,
  roleAttempted: string | null,
  success: boolean,
  method: 'email_password' | 'google',
  ipAddress: string | null,
  userAgent: string | null
) => {
  try {
    await prisma.accessLog.create({
      data: {
        userId: userId || undefined,
        emailAttempted,
        roleAttempted,
        success,
        method,
        ipAddress,
        userAgent,
      },
    });
  } catch (error) {
    console.error('Failed to log access attempt:', error);
    // Don't throw - logging failures shouldn't break auth flow
  }
};

// Generate JWT tokens
const generateTokens = (user: any) => {
  const payload = {
    id: user.id,
    email: user.email,
    role: user.role,
    type: 'access' as const,
  };

  const secret: Secret = process.env.JWT_SECRET || 'your-super-secret-jwt-key-for-development';
  const expiresIn: SignOptions['expiresIn'] = (process.env.JWT_EXPIRES_IN || '7d') as SignOptions['expiresIn'];
  const refreshExpiresIn: SignOptions['expiresIn'] = (process.env.JWT_REFRESH_EXPIRES_IN || '30d') as SignOptions['expiresIn'];

  const accessToken = jwt.sign(payload, secret, { expiresIn });
  const refreshToken = jwt.sign(payload, secret, { expiresIn: refreshExpiresIn });

  return { accessToken, refreshToken };
};

// Register vendor (Supabase-first flow)
router.post('/register-vendor', async (req, res) => {
  try {
    const {
      supabaseUserId,
      firstName,
      lastName,
      email,
      phone,
      shopName,
      description,
      address,
      city,
      state,
      zipCode,
      latitude,
      longitude,
      servicesOffered,
      operatingHours
    } = req.body;

    if (!supabaseUserId || !email || !firstName || !lastName || !shopName) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields for vendor registration'
      });
    }

    const existingVendor = await prisma.vendor.findFirst({
      where: {
        OR: [
          { userId: supabaseUserId },
          { user: { email: email.toLowerCase() } }
        ]
      },
      include: { user: true }
    });

    if (existingVendor) {
      return res.status(409).json({
        success: false,
        message: 'A vendor account already exists for this email address',
        status: existingVendor.status
      });
    }

    const normalizedLatitude =
      typeof latitude === 'number'
        ? latitude
        : latitude
          ? parseFloat(latitude)
          : 0;
    const normalizedLongitude =
      typeof longitude === 'number'
        ? longitude
        : longitude
          ? parseFloat(longitude)
          : 0;

    const user = await prisma.user.upsert({
      where: { id: supabaseUserId },
      update: {
        firstName,
        lastName,
        email: email.toLowerCase(),
        phone
      },
      create: {
        id: supabaseUserId,
        firstName,
        lastName,
        email: email.toLowerCase(),
        phone,
        password: 'supabase-managed',
        role: 'VENDOR',
        status: 'ACTIVE'
      }
    });

    const stringifyHours = (value: any) =>
      value ? JSON.stringify(value) : null;

    const vendor = await prisma.vendor.create({
      data: {
        userId: user.id,
        shopName,
        description: description || null,
        address: address || '',
        city: city || '',
        state: state || '',
        zipCode: zipCode || '',
        latitude: Number.isFinite(normalizedLatitude) ? normalizedLatitude : 0,
        longitude: Number.isFinite(normalizedLongitude) ? normalizedLongitude : 0,
        status: 'PENDING_APPROVAL',
        emailVerified: false,
        verificationToken: null,
        verificationTokenExpiresAt: null,
        rejectionReason: null,
        mondayHours: stringifyHours(operatingHours?.monday),
        tuesdayHours: stringifyHours(operatingHours?.tuesday),
        wednesdayHours: stringifyHours(operatingHours?.wednesday),
        thursdayHours: stringifyHours(operatingHours?.thursday),
        fridayHours: stringifyHours(operatingHours?.friday),
        saturdayHours: stringifyHours(operatingHours?.saturday),
        sundayHours: stringifyHours(operatingHours?.sunday)
      }
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'VENDOR_REGISTRATION',
        resource: 'VENDOR',
        resourceId: vendor.id,
        newData: JSON.stringify({
          shopName: vendor.shopName,
          email: user.email,
          status: vendor.status,
          servicesOffered: servicesOffered || [],
          businessType: req.body?.businessType || null,
          yearsInBusiness: req.body?.yearsInBusiness || null,
          numberOfEmployees: req.body?.numberOfEmployees || null
        })
      }
    }).catch(err => {
      console.error('Failed to create audit log for vendor registration:', err);
    });

    sendVendorSignupNotificationToManagers({
      shopName,
      ownerName: `${firstName} ${lastName}`,
      email,
      phone: phone || '',
      address: `${address || ''}, ${city || ''}, ${state || ''} ${zipCode || ''}`
    }).catch(err => {
      console.error('Failed to send manager notification email:', err);
    });

    res.status(201).json({
      success: true,
      vendor: {
        id: vendor.id,
        status: vendor.status
      }
    });
  } catch (error: any) {
    console.error('❌ Error registering vendor:', error);

    if (error.code === 'P2002') {
      return res.status(409).json({
        success: false,
        message: 'A vendor with this email already exists'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Internal server error during vendor registration',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

router.get('/vendor-status/:supabaseUserId', async (req, res) => {
  try {
    const { supabaseUserId } = req.params;

    if (!supabaseUserId) {
      return res.status(400).json({ success: false, message: 'Vendor id is required' });
    }

    const vendor = await prisma.vendor.findUnique({
      where: { userId: supabaseUserId }
    });

    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found' });
    }

    res.json({
      success: true,
      status: vendor.status,
      rejectionReason: vendor.rejectionReason,
      emailVerified: vendor.emailVerified,
      shopName: vendor.shopName
    });
  } catch (error) {
    console.error('Error fetching vendor status:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch vendor status' });
  }
});

// Static admin credentials (legacy fallback for local testing)
const STATIC_USERS = {
  'admin@homebonzenga.com': {
    id: 'admin-static-id',
    email: 'admin@homebonzenga.com',
    firstName: 'System',
    lastName: 'Admin',
    role: 'ADMIN',
    status: 'ACTIVE',
    password: 'admin123', // Plain text for static comparison
  },
};

// Login endpoint with role-based authentication
router.post('/login', rateLimitMiddleware, async (req, res) => {
  try {
    const { email, password } = req.body;
    const { ip, userAgent } = getClientInfo(req);
    const rateLimitInfo = (req as any).rateLimitInfo;

    // Validate inputs
    if (!email || !password) {
      await logAccessAttempt(
        null,
        email || null,
        null,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const emailLower = email.toLowerCase();

    // Check static admin/manager credentials first
    const staticUser = STATIC_USERS[emailLower as keyof typeof STATIC_USERS];
    
    if (staticUser) {
      // Check if password matches static user
      if (password === staticUser.password) {
        // Success - decrement rate limit counter
        if (rateLimitInfo?.decrement) {
          rateLimitInfo.decrement();
        }

        // Generate tokens
        const tokens = generateTokens(staticUser);

        // Log successful attempt
        await logAccessAttempt(
          staticUser.id,
          emailLower,
          staticUser.role,
          true,
          'email_password',
          ip,
          userAgent
        );

        // Return user without password
        const { password: _, ...userWithoutPassword } = staticUser;

        // Determine redirect path based on role (default to root for unknown roles)
        const redirectPath = staticUser.role === 'ADMIN'
          ? '/admin'
          : `/${staticUser.role.toLowerCase()}`;

        return res.json({
          user: userWithoutPassword,
          ...tokens,
          redirectPath,
        });
      } else {
        // Wrong password for static user
        await logAccessAttempt(
          staticUser.id,
          emailLower,
          staticUser.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(401).json({ message: 'Invalid credentials' });
      }
    }

    // If not a static user, check database
    const user = await prisma.user.findUnique({
      where: { email: emailLower },
    });

    // Log attempt (before checking password to avoid timing attacks)
    if (!user) {
      await logAccessAttempt(
        null,
        emailLower,
        null,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      await logAccessAttempt(
        user.id,
        emailLower,
        user.role,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Check if user is active
    if (user.status !== 'ACTIVE') {
      await logAccessAttempt(
        user.id,
        emailLower,
        user.role,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(403).json({ message: 'Account is not active' });
    }

    // Success - decrement rate limit counter
    if (rateLimitInfo?.decrement) {
      rateLimitInfo.decrement();
    }

    const { password: _, ...userWithoutPassword } = user;

    if (user.role === 'VENDOR') {
      const vendorProfile = await prisma.vendor.findUnique({
        where: { userId: user.id },
      });

      if (!vendorProfile) {
        await logAccessAttempt(
          user.id,
          emailLower,
          user.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(404).json({ message: 'Vendor profile not found' });
      }

      if (!vendorProfile.emailVerified) {
        await logAccessAttempt(
          user.id,
          emailLower,
          user.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(403).json({
          message: 'Please verify your email before signing in.',
          status: vendorProfile.status,
          emailVerified: false,
          code: 'EMAIL_NOT_VERIFIED',
        });
      }

      if (vendorProfile.status === 'REJECTED') {
        await logAccessAttempt(
          user.id,
          emailLower,
          user.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(403).json({
          message: 'Your vendor application has been rejected.',
          status: vendorProfile.status,
          reason: vendorProfile.rejectionReason || null,
          code: 'VENDOR_REJECTED',
        });
      }

      if (vendorProfile.status === 'PENDING') {
        await logAccessAttempt(
          user.id,
          emailLower,
          user.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(403).json({
          message: 'Your registration is still pending email verification.',
          status: vendorProfile.status,
          emailVerified: vendorProfile.emailVerified,
          code: 'VENDOR_PENDING_EMAIL',
        });
      }

      const tokens = generateTokens(user);

      await logAccessAttempt(
        user.id,
        emailLower,
        user.role,
        true,
        'email_password',
        ip,
        userAgent
      );

      const pendingMessage = 'Account verified. Waiting for manager approval. You will be notified.';

      return res.json({
        user: userWithoutPassword,
        vendor: {
          id: vendorProfile.id,
          status: vendorProfile.status,
          emailVerified: vendorProfile.emailVerified,
          rejectionReason: vendorProfile.rejectionReason,
        },
        status: vendorProfile.status,
        accessRestricted: vendorProfile.status !== 'APPROVED',
        message: vendorProfile.status === 'PENDING_APPROVAL' ? pendingMessage : 'Login successful',
        ...tokens,
        redirectPath: '/vendor',
      });
    }

    // Generate tokens for admin/manager
    const tokens = generateTokens(user);

    await logAccessAttempt(
      user.id,
      emailLower,
      user.role,
      true,
      'email_password',
      ip,
      userAgent
    );

    const redirectPath = user.role === 'ADMIN' ? '/admin' : '/manager';

    res.json({
      user: userWithoutPassword,
      ...tokens,
      redirectPath,
    });
  } catch (error) {
    console.error('Login error:', error);
    const { ip, userAgent } = getClientInfo(req);
    await logAccessAttempt(
      null,
      req.body.email || null,
      null,
      false,
      'email_password',
      ip,
      userAgent
    );
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Log Google OAuth login (called from frontend after successful OAuth)
router.post('/log-google-auth', async (req, res) => {
  try {
    const { userId, email, role, success, ipAddress, userAgent } = req.body;
    
    await logAccessAttempt(
      userId || null,
      email || null,
      role || null,
      success !== false, // Default to true if not specified
      'google',
      ipAddress || null,
      userAgent || null
    );
    
    res.json({ success: true });
  } catch (error) {
    console.error('Error logging Google auth:', error);
    // Don't fail the request if logging fails
    res.json({ success: true });
  }
});

// Register customer (user with CUSTOMER role)
router.post('/register-customer', async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      password,
      phone
    } = req.body;

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email }
    });

    if (existingUser) {
      return res.status(400).json({ message: 'User with this email already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user
    const user = await prisma.user.create({
      data: {
        firstName,
        lastName,
        email,
        password: hashedPassword,
        phone,
        role: 'CUSTOMER'
      }
    });

    res.status(201).json({
      message: 'Customer registration successful',
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role
      },
      profile: { role: 'CUSTOMER' }
    });
  } catch (error) {
    console.error('Error registering customer:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});


export default router;