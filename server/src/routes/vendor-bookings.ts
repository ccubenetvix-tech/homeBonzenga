import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// Get all bookings for a vendor
router.get('/bookings', requireAuth, requireRole(['VENDOR']), async (req: AuthenticatedRequest, res) => {
  try {
    // Get vendor ID from user
    const vendor = await prisma.vendor.findFirst({
      where: { userId: req.user!.id }
    });

    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found' });
    }

    const bookings = await prisma.booking.findMany({
      where: {
        vendorId: vendor.id,
        status: { in: ['PENDING', 'AWAITING_MANAGER', 'AWAITING_VENDOR_RESPONSE', 'AWAITING_BEAUTICIAN', 'CONFIRMED', 'IN_PROGRESS'] }
      },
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
        manager: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true
          }
        },
        employee: {
          select: {
            id: true,
            name: true,
            role: true,
            phone: true,
            email: true,
            experience: true,
            specialization: true
          }
        },
        address: true,
        serviceCatalog: true,
        items: {
          include: {
            service: true,
            catalogService: true,
            addons: {
              include: {
                addon: true
              }
            }
          }
        },
        products: {
          include: {
            productCatalog: true
          }
        },
        payments: true
      },
      orderBy: { scheduledDate: 'asc' }
    });

    res.json({
      success: true,
      data: bookings
    });
  } catch (error) {
    console.error('Error fetching vendor bookings:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch bookings' });
  }
});

// Approve a booking
router.put('/bookings/:id/approve', requireAuth, requireRole(['VENDOR']), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { employeeId } = req.body;

    // Get vendor
    const vendor = await prisma.vendor.findFirst({
      where: { userId: req.user!.id }
    });

    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found' });
    }

    // Verify booking exists and belongs to this vendor
    const booking = await prisma.booking.findFirst({
      where: {
        id,
        vendorId: vendor.id,
        status: { in: ['PENDING', 'AWAITING_VENDOR_RESPONSE'] }
      }
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found or not available for approval' });
    }

    const now = new Date();
    const status = 'AWAITING_BEAUTICIAN';

    const updatedBooking = await prisma.booking.update({
      where: { id },
      data: {
        status,
        employeeId: null,
        vendorRespondedAt: now,
        beauticianAssignedAt: null
      },
      include: {
        customer: true,
        vendor: {
          include: {
            user: true
          }
        },
        manager: true,
        employee: true,
        address: true,
        serviceCatalog: true,
        items: {
          include: {
            service: true,
            catalogService: true,
            addons: {
              include: {
                addon: true
              }
            }
          }
        },
        products: {
          include: {
            productCatalog: true
          }
        },
        payments: true
      }
    });

    await prisma.bookingEvent.create({
      data: {
        bookingId: updatedBooking.id,
        type: 'VENDOR_ACCEPTED',
        data: JSON.stringify({
          vendorId: vendor.id,
          status
        })
      }
    });

    res.json({
      success: true,
      message: 'Booking confirmed successfully',
      data: updatedBooking
    });
  } catch (error) {
    console.error('Error approving booking:', error);
    res.status(500).json({ success: false, message: 'Failed to approve booking' });
  }
});

// Reject a booking
router.put('/bookings/:id/reject', requireAuth, requireRole(['VENDOR']), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    // Get vendor
    const vendor = await prisma.vendor.findFirst({
      where: { userId: req.user!.id }
    });

    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found' });
    }

    // Verify booking exists and belongs to this vendor
    const booking = await prisma.booking.findFirst({
      where: {
        id,
        vendorId: vendor.id,
        status: { in: ['PENDING', 'AWAITING_VENDOR_RESPONSE'] }
      }
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found or not available for rejection' });
    }

    const updatedBooking = await prisma.booking.update({
      where: { id },
      data: {
        status: 'AWAITING_MANAGER',
        vendorId: null,
        managerId: null,
        managerAssignedAt: null,
        vendorRespondedAt: new Date(),
        beauticianAssignedAt: null
      },
      include: {
        customer: true,
        vendor: {
          include: {
            user: true
          }
        },
        manager: true,
        address: true,
        serviceCatalog: true,
        items: {
          include: {
            service: true,
            catalogService: true,
            addons: {
              include: {
                addon: true
              }
            }
          }
        },
        products: {
          include: {
            productCatalog: true
          }
        }
      }
    });

    await prisma.bookingEvent.create({
      data: {
        bookingId: updatedBooking.id,
        type: 'VENDOR_REJECTED',
        data: JSON.stringify({
          vendorId: vendor.id,
          reason: reason || null
        })
      }
    });

    res.json({
      success: true,
      message: 'Booking rejected successfully',
      data: updatedBooking
    });
  } catch (error) {
    console.error('Error rejecting booking:', error);
    res.status(500).json({ success: false, message: 'Failed to reject booking' });
  }
});

// Assign beautician to booking
router.put('/bookings/:id/assign-beautician', requireAuth, requireRole(['VENDOR']), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { employeeId, beautician } = req.body as {
      employeeId?: string;
      beautician?: {
        name: string;
        role?: string;
        email?: string;
        phone?: string;
        experience?: number;
        specialization?: string;
      };
    };

    const vendor = await prisma.vendor.findFirst({
      where: { userId: req.user!.id },
    });

    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found' });
    }

    const booking = await prisma.booking.findFirst({
      where: {
        id,
        vendorId: vendor.id,
        status: { in: ['AWAITING_BEAUTICIAN', 'AWAITING_VENDOR_RESPONSE'] },
      },
    });

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found or not awaiting beautician assignment',
      });
    }

    let assignedEmployeeId = employeeId || null;

    if (assignedEmployeeId) {
      const employee = await prisma.employee.findFirst({
        where: {
          id: assignedEmployeeId,
          vendorId: vendor.id,
          status: 'ACTIVE',
        },
      });

      if (!employee) {
        return res.status(404).json({ success: false, message: 'Employee not found' });
      }
    } else if (beautician && beautician.name) {
      const createdEmployee = await prisma.employee.create({
        data: {
          vendorId: vendor.id,
          name: beautician.name,
          role: beautician.role || 'Beautician',
          email: beautician.email || null,
          phone: beautician.phone || null,
          experience: beautician.experience ? Number(beautician.experience) : 0,
          specialization: beautician.specialization || null,
          status: 'ACTIVE',
        },
      });
      assignedEmployeeId = createdEmployee.id;
    } else {
      return res.status(400).json({
        success: false,
        message: 'Provide either employeeId or beautician details',
      });
    }

    const updatedBooking = await prisma.booking.update({
      where: { id },
      data: {
        status: 'BEAUTICIAN_ASSIGNED',
        employeeId: assignedEmployeeId,
        beauticianAssignedAt: new Date(),
        vendorRespondedAt: booking.vendorRespondedAt || new Date(),
      },
      include: {
        customer: true,
        vendor: {
          include: {
            user: true,
          },
        },
        manager: true,
        employee: true,
        address: true,
        serviceCatalog: true,
        items: {
          include: {
            service: true,
            catalogService: true,
            addons: {
              include: {
                addon: true,
              },
            },
          },
        },
        products: {
          include: {
            productCatalog: true,
          },
        },
        payments: true,
      },
    });

    await prisma.bookingEvent.create({
      data: {
        bookingId: updatedBooking.id,
        type: 'BEAUTICIAN_ASSIGNED',
        data: JSON.stringify({
          vendorId: vendor.id,
          employeeId: assignedEmployeeId,
        }),
      },
    });

    res.json({
      success: true,
      message: 'Beautician assigned successfully',
      data: updatedBooking,
    });
  } catch (error) {
    console.error('Error assigning beautician:', error);
    res.status(500).json({ success: false, message: 'Failed to assign beautician' });
  }
});

export default router;

