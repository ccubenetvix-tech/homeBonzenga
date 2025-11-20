import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Middleware to check if vendor is approved (blocks actions for pending vendors)
 * This should be used on routes that modify vendor data (services, products, employees)
 */
export const checkVendorApproved = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { vendorId: userId } = req.params;
    
    if (!userId) {
      return res.status(400).json({ message: 'Vendor ID is required' });
    }

    // Find vendor by userId
    const vendor = await prisma.vendor.findUnique({
      where: { userId }
    });

    // If vendor doesn't exist, allow through (will be created with PENDING status)
    // But this shouldn't happen in normal flow since vendor should exist
    if (!vendor) {
      console.warn(`⚠️  Vendor not found for userId: ${userId}`);
      return next();
    }

    // Block actions if vendor is not approved
    if (!vendor.emailVerified) {
      return res.status(403).json({
        message: 'Please verify your email before accessing vendor tools.',
        status: vendor.status,
        code: 'EMAIL_NOT_VERIFIED',
      });
    }

    if (vendor.status === 'REJECTED') {
      return res.status(403).json({
        message: 'Your vendor application has been rejected.',
        status: vendor.status,
        reason: vendor.rejectionReason || null,
        code: 'VENDOR_REJECTED',
      });
    }

    if (vendor.status !== 'APPROVED') {
      return res.status(403).json({
        message: 'Manager approval is required before you can manage vendor resources.',
        status: vendor.status,
        code: 'VENDOR_PENDING_APPROVAL',
      });
    }

    next();
  } catch (error) {
    console.error('Error checking vendor approval status:', error);
    next(); // Allow through on error to avoid breaking existing functionality
  }
};

