import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import employeesRouter from './employees';
import vendorProductsRouter from './vendor-products';
import { checkVendorApproved } from '../middleware/vendorApproval';

const router = Router();
const prisma = new PrismaClient();

// Test endpoint to verify route is working
router.get('/test', (req, res) => {
  res.json({ message: 'Vendor routes are working!' });
});

// Middleware to protect routes (simplified for demo)
const protect = (req: any, res: any, next: any) => {
  // Temporarily allow all requests for debugging
  // In production, verify JWT token here
  console.log('Vendor route accessed:', req.path, 'Auth header:', req.headers.authorization ? 'Present' : 'Missing');
  next();
};

// Get vendor profile
router.get('/:vendorId/profile', protect, async (req, res) => {
  try {
    const { vendorId: userId } = req.params;
    console.log('📋 Profile Route - Vendor ID from request:', userId);

    // Validate input
    if (!userId || userId.trim() === '') {
      console.error('❌ Profile Route Error: Missing vendorId parameter');
      return res.status(400).json({ 
        success: false,
        message: 'Vendor ID is required',
        error: 'Missing vendorId parameter'
      });
    }

    let vendor;
    try {
      vendor = await prisma.vendor.findUnique({
        where: { userId },  
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true
            }
          },
          services: {
            select: {
              id: true,
              name: true,
              price: true,
              duration: true,
              isActive: true
            }
          },
          bookings: {
            include: {
              customer: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true
                }
              },
              items: {
                include: {
                  service: {
                    select: {
                      id: true,
                      name: true,
                      price: true
                    }
                  }
                }
              }
            }
          },
          reviews: {
            select: {
              id: true,
              rating: true,
              comment: true
            }
          }
        }
      });
      console.log('✅ Profile Route - Vendor found:', vendor ? `Yes (${vendor.id})` : 'No');
    } catch (vendorError: any) {
      console.error('❌ Profile Route Error - Failed to fetch vendor:', vendorError);
      console.error('Error message:', vendorError?.message);
      console.error('Error stack:', vendorError?.stack);
      throw vendorError;
    }

    if (!vendor) {
      console.warn('⚠️ Profile Route - Vendor not found for userId:', userId);
      return res.status(404).json({ 
        success: false,
        message: 'Vendor not found',
        error: 'Vendor not found for the provided user ID'
      });
    }

    // Safe calculations with optional chaining
    const bookings = vendor.bookings || [];
    const totalBookings = bookings.length || 0;
    const completedBookings = bookings.filter((b: any) => b?.status === 'COMPLETED').length || 0;
    const totalRevenue = bookings
      .filter((b: any) => b?.status === 'COMPLETED')
      .reduce((sum: number, b: any) => {
        const total = b?.total;
        return sum + (typeof total === 'number' ? total : (typeof total === 'string' ? parseFloat(total) || 0 : 0));
      }, 0);

    // Safe average rating calculation
    const reviews = vendor.reviews || [];
    const totalReviews = reviews.length || 0;
    const averageRating = totalReviews > 0
      ? reviews.reduce((sum: number, r: any) => {
          const rating = r?.rating;
          return sum + (typeof rating === 'number' ? rating : (typeof rating === 'string' ? parseFloat(rating) || 0 : 0));
        }, 0) / totalReviews
      : 0;

    // Safe date conversions
    const createdAt = vendor.createdAt instanceof Date 
      ? vendor.createdAt.toISOString() 
      : (typeof vendor.createdAt === 'string' ? vendor.createdAt : new Date().toISOString());
    const updatedAt = vendor.updatedAt instanceof Date 
      ? vendor.updatedAt.toISOString() 
      : (typeof vendor.updatedAt === 'string' ? vendor.updatedAt : new Date().toISOString());

    const profile = {
      id: String(vendor.id || ''),
      shopName: String(vendor.shopName || ''),
      description: vendor.description || null,
      address: String(vendor.address || ''),
      city: String(vendor.city || ''),
      state: String(vendor.state || ''),
      zipCode: String(vendor.zipCode || ''),
      status: String(vendor.status || 'PENDING'),
      emailVerified: Boolean(vendor.emailVerified),
      rejectionReason: vendor.rejectionReason || null,
      createdAt: createdAt,
      updatedAt: updatedAt,
      user: vendor.user || null,
      services: (vendor.services || []).map((s: any) => ({
        id: String(s.id || ''),
        name: String(s.name || ''),
        price: typeof s.price === 'number' ? Number(s.price) : (typeof s.price === 'string' ? parseFloat(s.price) || 0 : 0),
        duration: typeof s.duration === 'number' ? Number(s.duration) : (typeof s.duration === 'string' ? parseInt(s.duration) || 0 : 0),
        isActive: Boolean(s.isActive !== undefined ? s.isActive : true)
      })),
      stats: {
        totalBookings: Number(totalBookings) || 0,
        completedBookings: Number(completedBookings) || 0,
        totalRevenue: Number(totalRevenue) || 0,
        averageRating: Number(averageRating) || 0,
        totalReviews: Number(totalReviews) || 0
      }
    };

    console.log('✅ Profile Route - Profile data prepared for userId:', userId, 'Status:', vendor.status);
    res.json({
      success: true,
      ...profile
    });
  } catch (error: any) {
    console.error('❌ Profile Route Error:', error);
    console.error('Error message:', error?.message || 'Unknown error');
    console.error('Error stack:', error?.stack || 'No stack trace');
    console.error('Error name:', error?.name || 'Unknown');
    
    res.status(500).json({ 
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? (error?.message || 'Unknown error') : 'Internal server error',
      stack: process.env.NODE_ENV === 'development' ? error?.stack : undefined
    });
  }
});

// Update vendor profile
router.put('/:vendorId/profile', protect, async (req, res) => {
  try {
    const { vendorId: userId } = req.params;
    const updateData = req.body;

    // Find the vendor record first
    const vendor = await prisma.vendor.findUnique({
      where: { userId }
    });

    if (!vendor) {
      return res.status(404).json({ message: 'Vendor not found' });
    }

    // Update user data
    if (updateData.firstName || updateData.lastName || updateData.email || updateData.phone) {
      await prisma.user.update({
        where: { id: userId },
        data: {
          firstName: updateData.firstName,
          lastName: updateData.lastName,
          email: updateData.email,
          phone: updateData.phone
        }
      });
    }

    // Update vendor data
    const vendorUpdateData: any = {};
    if (updateData.shopName) vendorUpdateData.shopName = updateData.shopName;
    if (updateData.description) vendorUpdateData.description = updateData.description;
    if (updateData.address) vendorUpdateData.address = updateData.address;
    if (updateData.city) vendorUpdateData.city = updateData.city;
    if (updateData.state) vendorUpdateData.state = updateData.state;
    if (updateData.zipCode) vendorUpdateData.zipCode = updateData.zipCode;
    if (updateData.businessType) vendorUpdateData.businessType = updateData.businessType;
    if (updateData.yearsInBusiness) vendorUpdateData.yearsInBusiness = updateData.yearsInBusiness;
    if (updateData.numberOfEmployees) vendorUpdateData.numberOfEmployees = updateData.numberOfEmployees;

    if (Object.keys(vendorUpdateData).length > 0) {
      await prisma.vendor.update({
        where: { id: vendor.id },
        data: vendorUpdateData
      });
    }

    res.json({ message: 'Profile updated successfully' });
  } catch (error) {
    console.error('Error updating vendor profile:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Get vendor services
router.get('/:vendorId/services', protect, async (req, res) => {
  try {
    const { vendorId: userId } = req.params;
    console.log(`📥 GET /api/vendor/${userId}/services - Fetching vendor services`);

    // Find the vendor record for this user
    let vendor = await prisma.vendor.findUnique({
      where: { userId }
    });
    console.log(`Vendor found:`, vendor ? `Yes (${vendor.id})` : 'No');

    // Auto-create vendor record if it doesn't exist
    if (!vendor) {
      const user = await prisma.user.findUnique({
        where: { id: userId }
      });

      if (!user || user.role !== 'VENDOR') {
        return res.status(404).json({ message: 'Vendor user not found' });
      }

      console.log(`Auto-creating vendor record for user ${user.email}`);
      vendor = await prisma.vendor.create({
        data: {
          userId: user.id,
          shopName: `${user.firstName} ${user.lastName}'s Shop`,
          description: 'Please update your shop description',
          address: '123 Main Street',
          city: 'City',
          state: 'State',
          zipCode: '00000',
          latitude: 0,
          longitude: 0,
          status: 'PENDING'
        }
      });
    }

    const services = await prisma.service.findMany({
      where: { vendorId: vendor.id },
      include: {
        categories: {
          include: {
            category: {
              select: {
                id: true,
                name: true
              }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    // Transform services to include category name for frontend compatibility
    const servicesWithCategory = services.map(service => ({
      ...service,
      category: service.categories && service.categories.length > 0 
        ? service.categories[0].category.name 
        : 'Other'
    }));

    res.json({ services: servicesWithCategory });
  } catch (error) {
    console.error('Error fetching vendor services:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Get service categories
router.get('/categories', async (req, res) => {
  try {
    const categories = await prisma.serviceCategoryModel.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' }
    });

    res.json({ categories });
  } catch (error) {
    console.error('Error fetching categories:', error);
    res.status(500).json({ message: 'Failed to fetch categories' });
  }
});

// Create new service
router.post('/:vendorId/services', protect, checkVendorApproved, async (req, res) => {
  try {
    const { vendorId: userId } = req.params; // This is actually the user ID
    const { name, description, price, duration, categoryId } = req.body;
    console.log(`📥 POST /api/vendor/${userId}/services - Creating service`);

    // Validate required fields
    if (!name || !description || !price || !categoryId) {
      return res.status(400).json({ message: 'Missing required fields: name, description, price, categoryId' });
    }

    // Find the vendor record for this user
    let vendor = await prisma.vendor.findUnique({
      where: { userId }
    });
    console.log(`Vendor found:`, vendor ? `Yes (${vendor.id})` : 'No');

    // Auto-create vendor record if it doesn't exist
    if (!vendor) {
      const user = await prisma.user.findUnique({
        where: { id: userId }
      });

      if (!user || user.role !== 'VENDOR') {
        console.error(`❌ User ${userId} not found or not a vendor`);
        return res.status(404).json({ message: 'Vendor user not found' });
      }

      console.log(`🔧 Auto-creating vendor record for user ${user.email}`);
      vendor = await prisma.vendor.create({
        data: {
          userId: user.id,
          shopName: `${user.firstName} ${user.lastName}'s Shop`,
          description: 'Please update your shop description',
          address: '123 Main Street',
          city: 'City',
          state: 'State',
          zipCode: '00000',
          latitude: 0,
          longitude: 0,
          status: 'PENDING'
        }
      });
      console.log(`✅ Vendor record created: ${vendor.id}`);
    }

    // Verify category exists
    const category = await prisma.serviceCategoryModel.findUnique({
      where: { id: categoryId }
    });

    if (!category) {
      return res.status(400).json({ message: 'Invalid category ID' });
    }

    console.log(`Creating service for vendor ${vendor.id} in category ${category.name}`);
    const service = await prisma.service.create({
      data: {
        name,
        description,
        price: parseFloat(price),
        duration: parseInt(duration),
        vendorId: vendor.id, // Use the actual vendor ID
        isActive: true
      }
    });

    // Create category mapping
    await prisma.serviceCategoryMap.create({
      data: {
        serviceId: service.id,
        categoryId: categoryId
      }
    });

    console.log(`✅ Service created: ${service.id} with category: ${category.name}`);
    res.status(201).json({ 
      service: {
        ...service,
        category: category.name
      }
    });
  } catch (error) {
    console.error('❌ Error creating service:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Update service
router.put('/:vendorId/services/:serviceId', protect, async (req, res) => {
  try {
    const { serviceId } = req.params;
    const { name, description, price, duration, category, isActive } = req.body;

    const service = await prisma.service.update({
      where: { id: serviceId },
      data: {
        name,
        description,
        price: parseFloat(price),
        duration: parseInt(duration),
        isActive: isActive !== undefined ? isActive : true
      }
    });

    res.json({ service });
  } catch (error) {
    console.error('Error updating service:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Delete service
router.delete('/:vendorId/services/:serviceId', protect, async (req, res) => {
  try {
    const { serviceId } = req.params;

    await prisma.service.delete({
      where: { id: serviceId }
    });

    res.json({ message: 'Service deleted successfully' });
  } catch (error) {
    console.error('Error deleting service:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Get vendor appointments
router.get('/:vendorId/appointments', protect, async (req, res) => {
  try {
    const { vendorId: userId } = req.params;
    const { status, limit = 50 } = req.query;
    
    console.log('📅 Appointments Route - Vendor ID from request:', userId);
    console.log('📅 Appointments Route - Query params:', { status, limit });

    // Validate input
    if (!userId || userId.trim() === '') {
      console.error('❌ Appointments Route Error: Missing vendorId parameter');
      return res.status(400).json({ 
        success: false,
        message: 'Vendor ID is required',
        error: 'Missing vendorId parameter'
      });
    }

    // Find the vendor record for this user
    let vendor;
    try {
      vendor = await prisma.vendor.findUnique({
        where: { userId },
        select: { id: true }
      });
      console.log('✅ Appointments Route - Vendor found:', vendor ? `Yes (${vendor.id})` : 'No');
    } catch (vendorError: any) {
      console.error('❌ Appointments Route Error - Failed to fetch vendor:', vendorError);
      console.error('Error message:', vendorError?.message);
      console.error('Error stack:', vendorError?.stack);
      throw vendorError;
    }

    if (!vendor) {
      console.warn('⚠️ Appointments Route - Vendor not found for userId:', userId);
      return res.status(404).json({ 
        success: false,
        message: 'Vendor not found',
        error: 'Vendor not found for the provided user ID'
      });
    }

    // Build where clause safely
    const whereClause: any = {
      vendorId: vendor.id
    };

    if (status && status !== 'all' && typeof status === 'string') {
      whereClause.status = status.toUpperCase();
    }

    // Parse limit safely
    const limitNum = typeof limit === 'string' ? parseInt(limit, 10) : (typeof limit === 'number' ? limit : 50);
    const safeLimit = isNaN(limitNum) || limitNum <= 0 ? 50 : Math.min(limitNum, 100); // Max 100

    let appointments: any[] = [];
    try {
      appointments = await prisma.booking.findMany({
        where: whereClause,
        include: {
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true
            }
          },
          items: {
            include: {
              service: {
                select: {
                  id: true,
                  name: true,
                  price: true,
                  duration: true
                }
              }
            }
          }
        },
        orderBy: { scheduledDate: 'desc' },
        take: safeLimit
      });
      console.log('✅ Appointments Route - Appointments fetched:', appointments.length);
    } catch (appointmentsError: any) {
      console.error('❌ Appointments Route Error - Failed to fetch appointments:', appointmentsError);
      console.error('Error message:', appointmentsError?.message);
      console.error('Error stack:', appointmentsError?.stack);
      throw appointmentsError;
    }

    // Safe transformation of appointments
    const transformedAppointments = appointments.map((appointment: any) => {
      try {
        const scheduledDate = appointment.scheduledDate instanceof Date
          ? appointment.scheduledDate.toISOString()
          : (typeof appointment.scheduledDate === 'string' ? appointment.scheduledDate : (appointment.createdAt instanceof Date ? appointment.createdAt.toISOString() : new Date().toISOString()));

        return {
          id: String(appointment.id || ''),
          customer: appointment.customer ? {
            id: String(appointment.customer.id || ''),
            firstName: String(appointment.customer.firstName || 'Unknown'),
            lastName: String(appointment.customer.lastName || ''),
            email: String(appointment.customer.email || ''),
            phone: String(appointment.customer.phone || '')
          } : {
            id: '',
            firstName: 'Unknown',
            lastName: '',
            email: '',
            phone: ''
          },
          items: (appointment.items || []).map((item: any) => ({
            id: String(item.id || ''),
            service: item.service ? {
              id: String(item.service.id || ''),
              name: String(item.service.name || 'Service'),
              price: typeof item.service.price === 'number' ? Number(item.service.price) : (typeof item.service.price === 'string' ? parseFloat(item.service.price) || 0 : 0),
              duration: typeof item.service.duration === 'number' ? Number(item.service.duration) : (typeof item.service.duration === 'string' ? parseInt(item.service.duration) || 0 : 0)
            } : null,
            quantity: typeof item.quantity === 'number' ? Number(item.quantity) : (typeof item.quantity === 'string' ? parseInt(item.quantity) || 1 : 1),
            price: typeof item.price === 'number' ? Number(item.price) : (typeof item.price === 'string' ? parseFloat(item.price) || 0 : 0)
          })),
          scheduledDate: scheduledDate,
          scheduledTime: String(appointment.scheduledTime || '10:00 AM'),
          status: String(appointment.status || 'PENDING'),
          total: typeof appointment.total === 'number' ? Number(appointment.total) : (typeof appointment.total === 'string' ? parseFloat(appointment.total) || 0 : 0),
          notes: appointment.notes || null,
          createdAt: appointment.createdAt instanceof Date ? appointment.createdAt.toISOString() : (typeof appointment.createdAt === 'string' ? appointment.createdAt : new Date().toISOString())
        };
      } catch (appointmentError: any) {
        console.error(`⚠️ Appointments Route - Error processing appointment ${appointment?.id}:`, appointmentError?.message || appointmentError);
        return null;
      }
    }).filter((appointment: any) => appointment !== null);

    console.log('✅ Appointments Route - Transformed appointments:', transformedAppointments.length);
    res.json({ 
      success: true,
      appointments: transformedAppointments,
      count: transformedAppointments.length
    });
  } catch (error: any) {
    console.error('❌ Appointments Route Error:', error);
    console.error('Error message:', error?.message || 'Unknown error');
    console.error('Error stack:', error?.stack || 'No stack trace');
    console.error('Error name:', error?.name || 'Unknown');
    
    res.status(500).json({ 
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? (error?.message || 'Unknown error') : 'Internal server error',
      stack: process.env.NODE_ENV === 'development' ? error?.stack : undefined,
      appointments: [],
      count: 0
    });
  }
});

// Get vendor revenue stats
router.get('/:vendorId/revenue', protect, async (req, res) => {
  try {
    const { vendorId: userId } = req.params;
    const { range = 'month' } = req.query;
    
    console.log('💰 Revenue Route - Vendor ID from request:', userId);
    console.log('💰 Revenue Route - Range:', range);

    // Validate input
    if (!userId || userId.trim() === '') {
      console.error('❌ Revenue Route Error: Missing vendorId parameter');
      return res.status(400).json({ 
        success: false,
        message: 'Vendor ID is required',
        error: 'Missing vendorId parameter'
      });
    }

    // Find the vendor record for this user
    let vendor;
    try {
      vendor = await prisma.vendor.findUnique({
        where: { userId },
        select: { id: true }
      });
      console.log('✅ Revenue Route - Vendor found:', vendor ? `Yes (${vendor.id})` : 'No');
    } catch (vendorError: any) {
      console.error('❌ Revenue Route Error - Failed to fetch vendor:', vendorError);
      console.error('Error message:', vendorError?.message);
      console.error('Error stack:', vendorError?.stack);
      throw vendorError;
    }

    if (!vendor) {
      console.warn('⚠️ Revenue Route - Vendor not found for userId:', userId);
      return res.status(404).json({ 
        success: false,
        message: 'Vendor not found',
        error: 'Vendor not found for the provided user ID'
      });
    }

    // Calculate date range safely
    const now = new Date();
    let startDate: Date;
    
    const rangeStr = String(range || 'month').toLowerCase();
    switch (rangeStr) {
      case 'week':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'quarter':
        startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        break;
      case 'year':
        startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        break;
      default: // month
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    // Get completed bookings in date range safely
    let bookings: any[] = [];
    try {
      bookings = await prisma.booking.findMany({
        where: {
          vendorId: vendor.id,
          status: 'COMPLETED',
          createdAt: {
            gte: startDate,
            lte: now
          }
        },
        include: {
          items: {
            include: {
              service: {
                select: {
                  id: true,
                  name: true,
                  price: true
                }
              }
            }
          },
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true
            }
          }
        }
      });
      console.log('✅ Revenue Route - Bookings fetched:', bookings.length);
    } catch (bookingsError: any) {
      console.error('❌ Revenue Route Error - Failed to fetch bookings:', bookingsError);
      console.error('Error message:', bookingsError?.message);
      console.error('Error stack:', bookingsError?.stack);
      throw bookingsError;
    }

    // Calculate stats safely with optional chaining
    const totalRevenue = bookings.reduce((sum: number, b: any) => {
      const total = b?.total;
      return sum + (typeof total === 'number' ? total : (typeof total === 'string' ? parseFloat(total) || 0 : 0));
    }, 0);
    const totalBookings = bookings.length || 0;
    const averageBookingValue = totalBookings > 0 ? totalRevenue / totalBookings : 0;

    // Get all-time stats for comparison safely
    let allTimeBookings: any[] = [];
    try {
      allTimeBookings = await prisma.booking.findMany({
        where: {
          vendorId: vendor.id,
          status: 'COMPLETED'
        },
        select: {
          id: true,
          total: true
        }
      });
    } catch (allTimeError: any) {
      console.error('⚠️ Revenue Route - Error fetching all-time bookings:', allTimeError?.message || allTimeError);
      allTimeBookings = [];
    }

    const allTimeRevenue = allTimeBookings.reduce((sum: number, b: any) => {
      const total = b?.total;
      return sum + (typeof total === 'number' ? total : (typeof total === 'string' ? parseFloat(total) || 0 : 0));
    }, 0);
    const previousPeriodRevenue = allTimeRevenue - totalRevenue;
    const revenueGrowth = previousPeriodRevenue > 0 
      ? ((totalRevenue - previousPeriodRevenue) / previousPeriodRevenue) * 100 
      : 0;

    // Get top services safely
    const serviceStats = new Map();
    bookings.forEach((booking: any) => {
      const items = booking.items || [];
      items.forEach((item: any) => {
        const service = item?.service;
        if (!service || !service.name) return;
        
        const serviceName = String(service.name);
        const itemPrice = typeof service.price === 'number' ? Number(service.price) : (typeof service.price === 'string' ? parseFloat(service.price) || 0 : 0);
        const quantity = typeof item.quantity === 'number' ? Number(item.quantity) : (typeof item.quantity === 'string' ? parseInt(item.quantity) || 1 : 1);
        const itemRevenue = itemPrice * quantity;

        if (serviceStats.has(serviceName)) {
          const current = serviceStats.get(serviceName);
          serviceStats.set(serviceName, {
            revenue: (current.revenue || 0) + itemRevenue,
            bookings: (current.bookings || 0) + 1
          });
        } else {
          serviceStats.set(serviceName, {
            revenue: itemRevenue,
            bookings: 1
          });
        }
      });
    });

    const topServices = Array.from(serviceStats.entries())
      .map(([name, stats]: [string, any]) => ({ 
        name: String(name),
        revenue: Number(stats.revenue || 0),
        bookings: Number(stats.bookings || 0)
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    // Mock monthly data for chart
    const monthlyData = [
      { month: 'Jan', revenue: 2800, bookings: 32 },
      { month: 'Feb', revenue: 3100, bookings: 35 },
      { month: 'Mar', revenue: 2900, bookings: 33 },
      { month: 'Apr', revenue: 3200, bookings: 36 },
      { month: 'May', revenue: 3400, bookings: 38 },
      { month: 'Jun', revenue: Number(totalRevenue) || 0, bookings: Number(totalBookings) || 0 }
    ];

    // Safe recent transactions
    const recentTransactions = bookings.slice(0, 10).map((booking: any) => {
      try {
        const firstItem = booking.items?.[0];
        const serviceName = firstItem?.service?.name || 'Multiple Services';
        const bookingTotal = booking?.total;
        const amount = typeof bookingTotal === 'number' ? Number(bookingTotal) : (typeof bookingTotal === 'string' ? parseFloat(bookingTotal) || 0 : 0);
        const createdAt = booking.createdAt instanceof Date ? booking.createdAt : new Date(booking.createdAt || Date.now());
        
        return {
          id: String(booking.id || ''),
          customer: String(booking.customerId || ''),
          service: String(serviceName),
          amount: amount,
          date: createdAt.toISOString().split('T')[0],
          status: String(booking.status || 'completed').toLowerCase()
        };
      } catch (txError: any) {
        console.error(`⚠️ Revenue Route - Error processing transaction ${booking?.id}:`, txError?.message || txError);
        return null;
      }
    }).filter((tx: any) => tx !== null);

    const stats = {
      totalRevenue: Number(allTimeRevenue) || 0,
      monthlyRevenue: Number(totalRevenue) || 0,
      weeklyRevenue: rangeStr === 'week' ? Number(totalRevenue) || 0 : 850,
      totalBookings: Number(allTimeBookings.length) || 0,
      completedBookings: Number(totalBookings) || 0,
      averageBookingValue: Number(averageBookingValue) || 0,
      revenueGrowth: Number(revenueGrowth) || 0,
      topServices,
      monthlyData,
      recentTransactions
    };

    console.log('✅ Revenue Route - Stats calculated successfully');
    res.json({
      success: true,
      ...stats
    });
  } catch (error: any) {
    console.error('❌ Revenue Route Error:', error);
    console.error('Error message:', error?.message || 'Unknown error');
    console.error('Error stack:', error?.stack || 'No stack trace');
    console.error('Error name:', error?.name || 'Unknown');
    
    res.status(500).json({ 
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? (error?.message || 'Unknown error') : 'Internal server error',
      stack: process.env.NODE_ENV === 'development' ? error?.stack : undefined,
      totalRevenue: 0,
      monthlyRevenue: 0,
      weeklyRevenue: 0,
      totalBookings: 0,
      completedBookings: 0,
      averageBookingValue: 0,
      revenueGrowth: 0,
      topServices: [],
      monthlyData: [],
      recentTransactions: []
    });
  }
});

// Get vendor dashboard stats
router.get('/:vendorId/dashboard', protect, async (req, res) => {
  try {
    const { vendorId: userId } = req.params;
    console.log('📊 Dashboard Route - Vendor ID from request:', userId);

    // Validate input
    if (!userId || userId.trim() === '') {
      console.error('❌ Dashboard Route Error: Missing vendorId parameter');
      return res.status(400).json({ 
        success: false,
        message: 'Vendor ID is required',
        error: 'Missing vendorId parameter'
      });
    }

    // Find the vendor record for this user
    let vendor;
    try {
      vendor = await prisma.vendor.findUnique({
        where: { userId },
        include: {
          bookings: {
            include: {
              items: {
                include: { service: true }
              },
              customer: true
            }
          },
          services: true,
          reviews: true
        }
      });
      console.log('📊 Dashboard Route - Vendor found:', vendor ? `Yes (${vendor.id})` : 'No');
    } catch (vendorError: any) {
      console.error('❌ Dashboard Route Error - Failed to fetch vendor:', vendorError);
      console.error('Error message:', vendorError?.message);
      console.error('Error stack:', vendorError?.stack);
      throw vendorError;
    }

    if (!vendor) {
      console.warn('⚠️ Dashboard Route - Vendor not found for userId:', userId);
      return res.status(404).json({ 
        success: false,
        message: 'Vendor not found',
        error: 'Vendor not found for the provided user ID'
      });
    }

    // Get recent bookings safely
    let recentBookings: any[] = [];
    try {
      recentBookings = await prisma.booking.findMany({
        where: { vendorId: vendor.id },
        include: {
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true
            }
          },
          items: {
            include: {
              service: {
                select: {
                  id: true,
                  name: true,
                  price: true,
                  duration: true
                }
              }
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        take: 5
      });
      console.log('✅ Dashboard Route - Recent bookings fetched:', recentBookings.length);
    } catch (bookingsError: any) {
      console.error('⚠️ Dashboard Route - Error fetching bookings:', bookingsError?.message || bookingsError);
      // Continue with empty array
      recentBookings = [];
    }

    // Get services safely
    let services: any[] = [];
    try {
      services = await prisma.service.findMany({
        where: { vendorId: vendor.id },
        orderBy: { createdAt: 'desc' },
        take: 4
      });
      console.log('✅ Dashboard Route - Services fetched:', services.length);
    } catch (servicesError: any) {
      console.error('⚠️ Dashboard Route - Error fetching services:', servicesError?.message || servicesError);
      // Continue with empty array
      services = [];
    }

    // Calculate stats safely with optional chaining
    let allBookings: any[] = [];
    try {
      allBookings = vendor.bookings || [];
    } catch (error: any) {
      console.error('⚠️ Dashboard Route - Error accessing vendor bookings:', error?.message || error);
      allBookings = [];
    }

    // Safe calculations with optional chaining
    const newBookings = allBookings.filter((b: any) => b?.status === 'PENDING').length || 0;
    const completedServices = allBookings.filter((b: any) => b?.status === 'COMPLETED').length || 0;
    
    // Safe monthly revenue calculation
    const currentMonthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const monthlyRevenue = allBookings
      .filter((b: any) => {
        if (!b?.status || b.status !== 'COMPLETED') return false;
        if (!b?.createdAt) return false;
        try {
          const bookingDate = b.createdAt instanceof Date ? b.createdAt : new Date(b.createdAt);
          return bookingDate >= currentMonthStart;
        } catch {
          return false;
        }
      })
      .reduce((sum: number, b: any) => {
        const total = b?.total;
        return sum + (typeof total === 'number' ? total : (typeof total === 'string' ? parseFloat(total) || 0 : 0));
      }, 0);

    const totalServices = services?.length || 0;
    const pendingBookings = allBookings.filter((b: any) => b?.status === 'PENDING').length || 0;
    const totalCustomers = new Set(allBookings.map((b: any) => b?.customerId).filter((id: any) => id)).size;

    // Safe average rating calculation
    let averageRating = 0;
    let totalReviews = 0;
    try {
      const reviews = vendor.reviews || [];
      totalReviews = reviews.length;
      if (totalReviews > 0) {
        const ratingSum = reviews.reduce((sum: number, r: any) => {
          const rating = r?.rating;
          return sum + (typeof rating === 'number' ? rating : (typeof rating === 'string' ? parseFloat(rating) || 0 : 0));
        }, 0);
        averageRating = ratingSum / totalReviews;
      }
    } catch (reviewsError: any) {
      console.error('⚠️ Dashboard Route - Error calculating reviews:', reviewsError?.message || reviewsError);
      averageRating = 0;
      totalReviews = 0;
    }

    const stats = {
      newBookings: Number(newBookings) || 0,
      completedServices: Number(completedServices) || 0,
      monthlyRevenue: Number(monthlyRevenue) || 0,
      totalServices: Number(totalServices) || 0,
      pendingBookings: Number(pendingBookings) || 0,
      totalCustomers: Number(totalCustomers) || 0,
      averageRating: Number(averageRating) || 0,
      totalReviews: Number(totalReviews) || 0
    };

    // Safe transformation of recent appointments
    const transformedRecentAppointments = (recentBookings || []).map((booking: any) => {
      try {
        const scheduledDate = booking.scheduledDate instanceof Date
          ? booking.scheduledDate.toISOString()
          : (typeof booking.scheduledDate === 'string' ? booking.scheduledDate : (booking.createdAt instanceof Date ? booking.createdAt.toISOString() : new Date().toISOString()));

        return {
          id: String(booking.id || ''),
          customer: booking.customer ? {
            id: String(booking.customer.id || ''),
            firstName: String(booking.customer.firstName || 'Unknown'),
            lastName: String(booking.customer.lastName || ''),
            email: String(booking.customer.email || ''),
            phone: String(booking.customer.phone || '')
          } : {
            id: '',
            firstName: 'Unknown',
            lastName: '',
            email: '',
            phone: ''
          },
          items: (booking.items || []).map((item: any) => ({
            id: String(item.id || ''),
            service: item.service ? {
              id: String(item.service.id || ''),
              name: String(item.service.name || 'Service'),
              price: typeof item.service.price === 'number' ? Number(item.service.price) : (typeof item.service.price === 'string' ? parseFloat(item.service.price) || 0 : 0),
              duration: typeof item.service.duration === 'number' ? Number(item.service.duration) : (typeof item.service.duration === 'string' ? parseInt(item.service.duration) || 0 : 0)
            } : null,
            quantity: typeof item.quantity === 'number' ? Number(item.quantity) : (typeof item.quantity === 'string' ? parseInt(item.quantity) || 1 : 1),
            price: typeof item.price === 'number' ? Number(item.price) : (typeof item.price === 'string' ? parseFloat(item.price) || 0 : 0)
          })),
          scheduledDate: scheduledDate,
          scheduledTime: String(booking.scheduledTime || '10:00 AM'),
          status: String(booking.status || 'PENDING'),
          total: typeof booking.total === 'number' ? Number(booking.total) : (typeof booking.total === 'string' ? parseFloat(booking.total) || 0 : 0),
          createdAt: booking.createdAt instanceof Date ? booking.createdAt.toISOString() : (typeof booking.createdAt === 'string' ? booking.createdAt : new Date().toISOString())
        };
      } catch (bookingError: any) {
        console.error(`⚠️ Dashboard Route - Error processing booking ${booking?.id}:`, bookingError?.message || bookingError);
        return null;
      }
    }).filter((appointment: any) => appointment !== null);

    // Safe transformation of services
    const transformedServices = (services || []).map((service: any) => {
      try {
        return {
          id: String(service.id || ''),
          name: String(service.name || 'Service'),
          description: service.description || '',
          price: typeof service.price === 'number' ? Number(service.price) : (typeof service.price === 'string' ? parseFloat(service.price) || 0 : 0),
          duration: typeof service.duration === 'number' ? Number(service.duration) : (typeof service.duration === 'string' ? parseInt(service.duration) || 0 : 0),
          category: service.category || 'Other',
          isActive: Boolean(service.isActive !== undefined ? service.isActive : true),
          createdAt: service.createdAt instanceof Date ? service.createdAt.toISOString() : (typeof service.createdAt === 'string' ? service.createdAt : new Date().toISOString())
        };
      } catch (serviceError: any) {
        console.error(`⚠️ Dashboard Route - Error processing service ${service?.id}:`, serviceError?.message || serviceError);
        return null;
      }
    }).filter((service: any) => service !== null);

    console.log('✅ Dashboard Route - Data prepared successfully');
    console.log('📊 Stats:', JSON.stringify(stats));
    console.log('📋 Recent appointments:', transformedRecentAppointments.length);
    console.log('🛍️ Services:', transformedServices.length);

    res.json({
      success: true,
      stats,
      recentAppointments: transformedRecentAppointments,
      services: transformedServices
    });
  } catch (error: any) {
    console.error('❌ Dashboard Route Error:', error);
    console.error('Error message:', error?.message || 'Unknown error');
    console.error('Error stack:', error?.stack || 'No stack trace');
    console.error('Error name:', error?.name || 'Unknown');
    console.error('Full error object:', JSON.stringify(error, Object.getOwnPropertyNames(error)));
    
    res.status(500).json({ 
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? (error?.message || 'Unknown error') : 'Internal server error',
      stack: process.env.NODE_ENV === 'development' ? error?.stack : undefined,
      stats: {
        newBookings: 0,
        completedServices: 0,
        monthlyRevenue: 0,
        totalServices: 0,
        pendingBookings: 0,
        totalCustomers: 0,
        averageRating: 0,
        totalReviews: 0
      },
      recentAppointments: [],
      services: []
    });
  }
});

// Update booking status (accept/reject)
router.put('/bookings/:id/status', protect, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;
    
    console.log('📝 Booking Status Route - Booking ID:', id);
    console.log('📝 Booking Status Route - Status:', status);
    console.log('📝 Booking Status Route - Reason:', reason);

    // Validate input
    if (!id || id.trim() === '') {
      console.error('❌ Booking Status Route Error: Missing booking ID');
      return res.status(400).json({ 
        success: false,
        message: 'Booking ID is required',
        error: 'Missing booking ID parameter'
      });
    }

    if (!status || typeof status !== 'string') {
      console.error('❌ Booking Status Route Error: Missing or invalid status');
      return res.status(400).json({ 
        success: false,
        message: 'Status is required',
        error: 'Missing or invalid status parameter'
      });
    }

    const statusUpper = String(status).toUpperCase();
    if (!['CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'PENDING'].includes(statusUpper)) {
      console.error('❌ Booking Status Route Error: Invalid status value:', status);
      return res.status(400).json({ 
        success: false,
        message: 'Invalid status. Allowed values: CONFIRMED, REJECTED, CANCELLED, COMPLETED, PENDING',
        error: 'Invalid status value'
      });
    }

    // Find booking
    let booking;
    try {
      booking = await prisma.booking.findUnique({
        where: { id },
        include: { 
          vendor: {
            select: {
              id: true,
              shopName: true
            }
          },
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true
            }
          }
        }
      });
      console.log('✅ Booking Status Route - Booking found:', booking ? `Yes (${booking.id})` : 'No');
    } catch (bookingError: any) {
      console.error('❌ Booking Status Route Error - Failed to fetch booking:', bookingError);
      console.error('Error message:', bookingError?.message);
      console.error('Error stack:', bookingError?.stack);
      throw bookingError;
    }

    if (!booking) {
      console.warn('⚠️ Booking Status Route - Booking not found:', id);
      return res.status(404).json({ 
        success: false,
        message: 'Booking not found',
        error: 'Booking not found for the provided ID'
      });
    }

    // Update booking
    let updatedBooking;
    try {
      updatedBooking = await prisma.booking.update({
        where: { id },
        data: {
          status: statusUpper,
          cancellationReason: (statusUpper === 'REJECTED' || statusUpper === 'CANCELLED') && reason 
            ? String(reason) 
            : undefined
        },
        include: {
          vendor: {
            select: {
              id: true,
              shopName: true
            }
          },
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true
            }
          },
          items: {
            include: {
              service: {
                select: {
                  id: true,
                  name: true,
                  price: true
                }
              }
            }
          }
        }
      });
      console.log('✅ Booking Status Route - Booking updated successfully');
    } catch (updateError: any) {
      console.error('❌ Booking Status Route Error - Failed to update booking:', updateError);
      console.error('Error message:', updateError?.message);
      console.error('Error stack:', updateError?.stack);
      throw updateError;
    }

    // Safe transformation
    const transformedBooking = {
      id: String(updatedBooking.id || ''),
      status: String(updatedBooking.status || 'PENDING'),
      cancellationReason: updatedBooking.cancellationReason || null,
      scheduledDate: updatedBooking.scheduledDate instanceof Date 
        ? updatedBooking.scheduledDate.toISOString() 
        : (typeof updatedBooking.scheduledDate === 'string' ? updatedBooking.scheduledDate : new Date().toISOString()),
      scheduledTime: String(updatedBooking.scheduledTime || ''),
      total: typeof updatedBooking.total === 'number' ? Number(updatedBooking.total) : (typeof updatedBooking.total === 'string' ? parseFloat(updatedBooking.total) || 0 : 0),
      vendor: updatedBooking.vendor ? {
        id: String(updatedBooking.vendor.id || ''),
        shopName: String(updatedBooking.vendor.shopName || '')
      } : null,
      customer: updatedBooking.customer ? {
        id: String(updatedBooking.customer.id || ''),
        firstName: String(updatedBooking.customer.firstName || ''),
        lastName: String(updatedBooking.customer.lastName || ''),
        email: String(updatedBooking.customer.email || '')
      } : null,
      updatedAt: updatedBooking.updatedAt instanceof Date 
        ? updatedBooking.updatedAt.toISOString() 
        : new Date().toISOString()
    };

    res.json({ 
      success: true,
      message: 'Booking status updated successfully', 
      booking: transformedBooking 
    });
  } catch (error: any) {
    console.error('❌ Booking Status Route Error:', error);
    console.error('Error message:', error?.message || 'Unknown error');
    console.error('Error stack:', error?.stack || 'No stack trace');
    console.error('Error name:', error?.name || 'Unknown');
    
    res.status(500).json({ 
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? (error?.message || 'Unknown error') : 'Internal server error',
      stack: process.env.NODE_ENV === 'development' ? error?.stack : undefined
    });
  }
});

// Mount employee and product routes
router.use('/', employeesRouter);
router.use('/', vendorProductsRouter);

export default router;