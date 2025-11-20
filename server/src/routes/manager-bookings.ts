import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { getSupabaseAdmin } from '../lib/supabaseAdmin';

const router = Router();
const prisma = new PrismaClient();

// Get all bookings for manager dashboard (alias 1: with explicit /bookings)
router.get('/bookings', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const { status, bookingType, notesContains, page = '1', limit = '10' } = req.query;
    
    const where: any = {};
    if (status) where.status = status;
    if (bookingType) where.bookingType = bookingType;
    if (notesContains && String(notesContains).trim().length > 0) {
      where.notes = { contains: String(notesContains).trim() };
    }

    const bookings = await prisma.booking.findMany({
      where,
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
        vendor: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true
              }
            }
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
        serviceCatalog: true,
        address: true,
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
        payments: {
          select: {
            id: true,
            status: true,
            amount: true,
            method: true
          }
        }
      },
      orderBy: { scheduledDate: 'desc' },
      skip: (parseInt(page as string) - 1) * parseInt(limit as string),
      take: parseInt(limit as string)
    });

    const total = await prisma.booking.count({ where });

    res.json({
      success: true,
      data: {
        bookings,
        pagination: {
          page: parseInt(page as string),
          limit: parseInt(limit as string),
          total,
          pages: Math.ceil(total / parseInt(limit as string))
        }
      }
    });
  } catch (error) {
    console.error('Error fetching manager bookings:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch bookings' });
  }
});

// Supabase-powered view of at-home bookings
router.get('/at-home', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('bookings')
      .select(`
        id,
        status,
        total,
        subtotal,
        discount,
        tax,
        notes,
        duration,
        scheduled_date,
        scheduled_time,
        created_at,
        updated_at,
        customer:users!bookings_customer_id_fkey (
          id,
          first_name,
          last_name,
          email,
          phone
        ),
        address:addresses!bookings_address_id_fkey (
          id,
          street,
          city,
          state,
          zip_code
        ),
        payments:payments (
          id,
          status,
          amount,
          method
        )
      `)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Supabase fetch error for manager at-home bookings:', error);
      return res.status(500).json({ success: false, message: 'Failed to fetch at-home bookings from Supabase.' });
    }

    const parseMetadata = (raw: any) => {
      if (!raw) return null;
      if (typeof raw === 'object') return raw;
      try {
        return JSON.parse(String(raw));
      } catch {
        return null;
      }
    };

    const bookings = (data || [])
      .map((row: any) => {
        const metadata = parseMetadata(row.notes);
        const isAtHome = metadata?.flow === 'AT_HOME' || String(row.notes || '').toUpperCase().includes('AT_HOME');
        if (!isAtHome) {
          return null;
        }

        const items = Array.isArray(metadata?.services)
          ? metadata.services.map((service: any) => ({
              service: {
                name: service?.name || 'At-home service',
                price: Number(service?.price) || 0
              },
              quantity: Number(service?.quantity) || 1
            }))
          : [];

        const payments = Array.isArray(row.payments)
          ? row.payments.map((payment: any) => ({
              id: payment.id,
              status: payment.status,
              amount: Number(payment.amount) || 0,
              method: payment.method
            }))
          : [];

        const statusRaw = String(row.status || 'PENDING').toUpperCase();
        const status =
          statusRaw === 'PENDING'
            ? 'AWAITING_MANAGER'
            : statusRaw;

        return {
          id: row.id,
          status,
          bookingType: 'AT_HOME',
          total: Number(row.total) || 0,
          subtotal: Number(row.subtotal ?? row.total) || 0,
          discount: Number(row.discount) || 0,
          tax: Number(row.tax) || 0,
          duration: Number(row.duration) || 0,
          scheduledDate: row.scheduled_date,
          scheduledTime: row.scheduled_time,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          notes: metadata?.customerNotes || '',
          metadata,
          customer: {
            id: row.customer?.id || metadata?.createdBy?.id || '',
            firstName: row.customer?.first_name || metadata?.createdBy?.firstName || '',
            lastName: row.customer?.last_name || metadata?.createdBy?.lastName || '',
            email: row.customer?.email || metadata?.createdBy?.email || '',
            phone: row.customer?.phone || metadata?.phone || ''
          },
          vendor: metadata?.assignedVendor || null,
          address: {
            street: row.address?.street || '',
            city: row.address?.city || '',
            state: row.address?.state || '',
            zipCode: row.address?.zip_code || ''
          },
          items,
          payments
        };
      })
      .filter((booking: any) => booking !== null);

    res.json({
      success: true,
      data: {
        bookings
      }
    });
  } catch (err) {
    console.error('Error building at-home bookings feed for manager:', err);
    res.status(500).json({ success: false, message: 'Failed to load at-home bookings.' });
  }
});

// Lightweight sync endpoint (development use)
router.post('/at-home/sync', async (req, res) => {
  try {
    const { bookingId } = req.body || {};
    console.log('Received at-home booking sync payload', bookingId ? `for booking ${bookingId}` : '');
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to process at-home sync payload.' });
  }
});

// Get all bookings for manager dashboard (alias 2: base path '/')
router.get('/', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const { status, notesContains, page = '1', limit = '10' } = req.query as any;
    const where: any = {};
    if (status) where.status = status;
    if (notesContains && String(notesContains).trim().length > 0) {
      where.notes = { contains: String(notesContains).trim() };
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        vendor: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } }
          }
        },
        manager: { select: { id: true, firstName: true, lastName: true, email: true } },
        serviceCatalog: true,
        address: true,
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
        employee: { select: { id: true, name: true, role: true, phone: true, email: true, experience: true, specialization: true } }
      },
      orderBy: { scheduledDate: 'desc' },
      skip: (parseInt(page as string) - 1) * parseInt(limit as string),
      take: parseInt(limit as string)
    });

    const total = await prisma.booking.count({ where });

    res.json({
      success: true,
      data: {
        bookings,
        pagination: {
          page: parseInt(page as string),
          limit: parseInt(limit as string),
          total,
          pages: Math.ceil(total / parseInt(limit as string))
        }
      }
    });
  } catch (error) {
    console.error('Error fetching manager bookings (base path):', error);
    res.status(500).json({ success: false, message: 'Failed to fetch bookings' });
  }
});

// Assign vendor to a booking (alias 1)
router.put('/bookings/:id/assign-vendor', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { vendorId } = req.body;

    if (!vendorId) {
      return res.status(400).json({ success: false, message: 'Vendor ID is required' });
    }

    // Verify vendor exists and is approved
    const vendor = await prisma.vendor.findFirst({
      where: { id: vendorId, status: 'APPROVED' }
    });

    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found or not approved' });
    }

    // Update booking
    const booking = await prisma.booking.update({
      where: { id },
      data: {
        vendorId,
        managerId: req.user?.id || null,
        managerAssignedAt: new Date(),
        status: 'AWAITING_VENDOR_RESPONSE',
        vendorRespondedAt: null,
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
        serviceCatalog: true,
        address: true,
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
        bookingId: booking.id,
        type: 'MANAGER_ASSIGNED_VENDOR',
        data: JSON.stringify({
          managerId: req.user?.id || null,
          vendorId
        })
      }
    });

    res.json({
      success: true,
      message: 'Vendor assigned successfully',
      data: booking
    });
  } catch (error) {
    console.error('Error assigning vendor:', error);
    res.status(500).json({ success: false, message: 'Failed to assign vendor' });
  }
});

// Assign vendor to a booking (alias 2: base path)
router.put('/:id/assign-vendor', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { vendorId } = req.body;

    if (!vendorId) {
      return res.status(400).json({ success: false, message: 'Vendor ID is required' });
    }

    const vendor = await prisma.vendor.findFirst({ where: { id: vendorId, status: 'APPROVED' } });
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found or not approved' });
    }

    const booking = await prisma.booking.update({
      where: { id },
      data: {
        vendorId,
        managerId: req.user?.id || null,
        managerAssignedAt: new Date(),
        status: 'AWAITING_VENDOR_RESPONSE',
        vendorRespondedAt: null,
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
        serviceCatalog: true,
        address: true,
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
        bookingId: booking.id,
        type: 'MANAGER_ASSIGNED_VENDOR',
        data: JSON.stringify({
          managerId: req.user?.id || null,
          vendorId
        })
      }
    });

    res.json({ success: true, message: 'Vendor assigned successfully', data: booking });
  } catch (error) {
    console.error('Error assigning vendor (base path):', error);
    res.status(500).json({ success: false, message: 'Failed to assign vendor' });
  }
});

// Get booking statistics for manager (alias 1)
router.get('/bookings/stats', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const [total, pending, awaitingManager, awaitingVendor, awaitingBeautician, confirmed, inProgress, completed] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({ where: { status: { in: ['PENDING', 'AWAITING_MANAGER', 'AWAITING_VENDOR_RESPONSE'] } } }),
      prisma.booking.count({ where: { status: 'AWAITING_MANAGER' } }),
      prisma.booking.count({ where: { status: 'AWAITING_VENDOR_RESPONSE' } }),
      prisma.booking.count({ where: { status: 'AWAITING_BEAUTICIAN' } }),
      prisma.booking.count({ where: { status: 'CONFIRMED' } }),
      prisma.booking.count({ where: { status: 'IN_PROGRESS' } }),
      prisma.booking.count({ where: { status: 'COMPLETED' } })
    ]);

    res.json({
      success: true,
      data: {
        total,
        pending,
        awaitingManager,
        awaitingVendor,
        awaitingBeautician,
        confirmed,
        inProgress,
        completed
      }
    });
  } catch (error) {
    console.error('Error fetching booking stats:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch stats' });
  }
});

// Get booking statistics for manager (alias 2: base path)
router.get('/stats', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const [total, pending, awaitingManager, awaitingVendor, awaitingBeautician, confirmed, inProgress, completed] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({ where: { status: { in: ['PENDING', 'AWAITING_MANAGER', 'AWAITING_VENDOR_RESPONSE'] } } }),
      prisma.booking.count({ where: { status: 'AWAITING_MANAGER' } }),
      prisma.booking.count({ where: { status: 'AWAITING_VENDOR_RESPONSE' } }),
      prisma.booking.count({ where: { status: 'AWAITING_BEAUTICIAN' } }),
      prisma.booking.count({ where: { status: 'CONFIRMED' } }),
      prisma.booking.count({ where: { status: 'IN_PROGRESS' } }),
      prisma.booking.count({ where: { status: 'COMPLETED' } })
    ]);

    res.json({
      success: true,
      data: {
        total,
        pending,
        awaitingManager,
        awaitingVendor,
        awaitingBeautician,
        confirmed,
        inProgress,
        completed
      }
    });
  } catch (error) {
    console.error('Error fetching booking stats (base path):', error);
    res.status(500).json({ success: false, message: 'Failed to fetch stats' });
  }
});

// Get all available employees (beauticians) for manager assignment
router.get('/employees', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const { status = 'ACTIVE', vendorId } = req.query;
    
    const where: any = {};
    if (status) {
      where.status = status;
    }
    if (vendorId) {
      where.vendorId = String(vendorId);
    }

    const employees = await prisma.employee.findMany({
      where,
      include: {
        vendor: {
          select: {
            id: true,
            shopName: true,
            user: {
              select: {
                email: true,
                phone: true
              }
            }
          }
        }
      },
      orderBy: { name: 'asc' }
    });

    res.json({
      success: true,
      data: employees.map(emp => ({
        id: emp.id,
        name: emp.name,
        role: emp.role,
        email: emp.email,
        phone: emp.phone,
        experience: emp.experience,
        specialization: emp.specialization,
        status: emp.status,
        rating: emp.rating,
        totalBookings: emp.totalBookings,
        vendor: emp.vendor ? {
          id: emp.vendor.id,
          shopName: emp.vendor.shopName,
          email: emp.vendor.user?.email,
          phone: emp.vendor.user?.phone
        } : null
      }))
    });
  } catch (error) {
    console.error('Error fetching employees for manager:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch employees' });
  }
});

// Assign employee (beautician) to a booking
router.put('/bookings/:id/assign-employee', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { employeeId } = req.body;

    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'employeeId is required' });
    }

    // Verify booking exists and is in a state that allows assignment
    const booking = await prisma.booking.findFirst({
      where: {
        id,
        status: { in: ['AWAITING_MANAGER', 'AWAITING_VENDOR_RESPONSE', 'PENDING'] }
      },
      include: {
        employee: true
      }
    });

    if (!booking) {
      return res.status(404).json({ 
        success: false, 
        message: 'Booking not found or not available for employee assignment' 
      });
    }

    // Verify employee exists and is active
    const employee = await prisma.employee.findFirst({
      where: {
        id: employeeId,
        status: 'ACTIVE'
      }
    });

    if (!employee) {
      return res.status(404).json({ 
        success: false, 
        message: 'Employee not found or not active' 
      });
    }

    const now = new Date();
    
    // Update booking with employee assignment
    const updatedBooking = await prisma.booking.update({
      where: { id },
      data: {
        employeeId,
        managerId: req.user!.id,
        status: 'CONFIRMED',
        beauticianAssignedAt: now,
        managerAssignedAt: now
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
        employee: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true
          }
        },
        vendor: {
          include: {
            user: {
              select: {
                email: true,
                phone: true
              }
            }
          }
        },
        address: true,
        items: {
          include: {
            catalogService: true,
            service: true
          }
        },
        products: {
          include: {
            productCatalog: true
          }
        }
      }
    });

    // Create booking event
    await prisma.bookingEvent.create({
      data: {
        bookingId: id,
        type: 'BEAUTICIAN_ASSIGNED',
        data: JSON.stringify({
          assignedBy: req.user!.id,
          employeeId,
          assignedAt: now.toISOString()
        })
      }
    });

    res.json({
      success: true,
      message: 'Employee assigned successfully',
      data: updatedBooking
    });
  } catch (error) {
    console.error('Error assigning employee to booking:', error);
    res.status(500).json({ success: false, message: 'Failed to assign employee' });
  }
});

export default router;

// ==================== ONE-TIME UTILITIES ====================

// Bulk update: set AWAITING_MANAGER for at-home PENDING bookings (notes contains 'at home')
router.put('/bookings/bulk/awaiting-manager', requireAuth, requireRole(['MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const { phrase = 'at home' } = (req.body || {}) as { phrase?: string };

    // Update bookings that are clearly at-home (by notes) and still pending
    const result = await prisma.booking.updateMany({
      where: {
        status: 'PENDING',
        notes: {
          contains: String(phrase).trim()
        }
      },
      data: {
        status: 'AWAITING_MANAGER'
      }
    });

    res.json({
      success: true,
      message: 'Bookings updated to AWAITING_MANAGER',
      data: {
        count: result.count,
        phrase
      }
    });
  } catch (error) {
    console.error('Error bulk-updating bookings to AWAITING_MANAGER:', error);
    res.status(500).json({ success: false, message: 'Failed to bulk update bookings' });
  }
});

