import express from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticate } from '../middleware/auth';
import type { AuthenticatedRequest } from '../middleware/auth';
import { sendVendorApprovalNotification, sendVendorRejectionNotification } from '../lib/emailService';

const router = express.Router();
const prisma = new PrismaClient();

// Middleware to protect routes - use proper JWT authentication
const protect = authenticate;

// Get manager dashboard data with comprehensive stats
router.get('/dashboard', protect, async (req, res) => {
  try {
    console.log('📊 Fetching manager dashboard data...');

    const [pendingVendorList, pendingVendorCount, approvedVendorCount, totalVendorCount, rejectedVendorCount] = await Promise.all([
      prisma.vendor.findMany({
        where: { status: 'PENDING_APPROVAL' },
        include: {
          user: {
            select: {
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
            },
          },
          services: { select: { id: true } },
          products: { select: { id: true } },
          employees: { select: { id: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.vendor.count({ where: { status: 'PENDING_APPROVAL' } }),
      prisma.vendor.count({ where: { status: 'APPROVED' } }),
      prisma.vendor.count(),
      prisma.vendor.count({ where: { status: 'REJECTED' } }),
    ]);

    const [totalAppointments, completedAppointments, recentAppointmentsRaw] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({ where: { status: 'COMPLETED' } }),
      prisma.booking.findMany({
        include: {
          customer: {
            select: {
              firstName: true,
              lastName: true,
            },
          },
          vendor: {
            select: {
              shopName: true,
            },
          },
          items: {
            include: {
              service: {
                select: { name: true },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: 5,
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const vendorStats = {
      pending: pendingVendorCount,
      approved: approvedVendorCount,
      total: totalVendorCount,
      rejected: rejectedVendorCount,
    };

    const appointmentStats = {
      total: totalAppointments,
      completed: completedAppointments,
    };

    const pendingVendors = pendingVendorList.map((vendor) => ({
      id: vendor.id,
      shopName: vendor.shopName,
      description: vendor.description || null,
      address: vendor.address || null,
      city: vendor.city || null,
      state: vendor.state || null,
      zipCode: vendor.zipCode || null,
      email: vendor.user?.email || null,
      phone: vendor.user?.phone || null,
      ownerName: `${vendor.user?.firstName || ''} ${vendor.user?.lastName || ''}`.trim(),
      serviceCount: vendor.services?.length || 0,
      productCount: vendor.products?.length || 0,
      employeeCount: vendor.employees?.length || 0,
      status: vendor.status,
      createdAt: vendor.createdAt,
    }));

    const recentAppointments = recentAppointmentsRaw.map((appointment) => ({
      id: appointment.id,
      customerName: `${appointment.customer?.firstName || 'Unknown'} ${appointment.customer?.lastName || ''}`.trim(),
      vendorName: appointment.vendor?.shopName || 'Unknown vendor',
      serviceName:
        appointment.items && appointment.items.length > 0
          ? appointment.items[0].service?.name || 'Service'
          : 'Service',
      scheduledDate: appointment.scheduledDate,
      scheduledTime: appointment.scheduledTime,
      status: appointment.status,
    }));

    res.json({
      success: true,
      data: {
        vendorStats,
        appointmentStats,
        pendingVendors,
        recentAppointments,
      },
    });
  } catch (error) {
    console.error('❌ Error fetching manager dashboard:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch manager dashboard data' });
  }
});

// Get pending vendors with full details
router.get('/vendors/pending', protect, async (req, res) => {
  try {
    console.log('📋 Fetching pending vendors...');
    
    // First, check if there are any vendors at all
    const allVendorsCount = await prisma.vendor.count();
    console.log(`📊 Total vendors in database: ${allVendorsCount}`);
    
    // Check vendors by status
    const pendingCount = await prisma.vendor.count({ where: { status: 'PENDING_APPROVAL' } });
    const approvedCount = await prisma.vendor.count({ where: { status: 'APPROVED' } });
    const rejectedCount = await prisma.vendor.count({ where: { status: 'REJECTED' } });
    console.log(`📊 Vendors by status - PENDING: ${pendingCount}, APPROVED: ${approvedCount}, REJECTED: ${rejectedCount}`);
    
    const vendors = await prisma.vendor.findMany({
      where: { status: 'PENDING_APPROVAL' },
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
            isActive: true
          }
        },
        products: {
          select: {
            id: true,
            name: true,
            price: true,
            isActive: true
          }
        },
        employees: {
          select: {
            id: true,
            name: true,
            role: true,
            status: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    console.log(`✅ Found ${vendors.length} pending vendors`);
    
    // Log details of each vendor
    vendors.forEach((vendor, index) => {
      console.log(`   Vendor ${index + 1}: ${vendor.shopName} (${vendor.id})`);
      console.log(`      User: ${vendor.user?.firstName} ${vendor.user?.lastName} (${vendor.user?.email})`);
      console.log(`      Services: ${vendor.services?.length || 0}, Products: ${vendor.products?.length || 0}, Employees: ${vendor.employees?.length || 0}`);
    });

    // Add stats to each pending vendor (with safe type conversions)
    const vendorsWithInfo = vendors.map((vendor: any) => {
      try {
        const createdAt = vendor.createdAt instanceof Date 
          ? vendor.createdAt.toISOString() 
          : (typeof vendor.createdAt === 'string' ? vendor.createdAt : new Date().toISOString());
        const updatedAt = vendor.updatedAt instanceof Date 
          ? vendor.updatedAt.toISOString() 
          : (typeof vendor.updatedAt === 'string' ? vendor.updatedAt : new Date().toISOString());

        return {
          id: String(vendor.id || ''),
          shopName: String(vendor.shopName || 'Unknown'),
          description: vendor.description || null,
          address: String(vendor.address || ''),
          city: String(vendor.city || ''),
          state: String(vendor.state || ''),
          zipCode: String(vendor.zipCode || ''),
          status: String(vendor.status || 'PENDING'),
          createdAt: createdAt,
          updatedAt: updatedAt,
          user: vendor.user ? {
            id: String(vendor.user.id || ''),
            firstName: String(vendor.user.firstName || ''),
            lastName: String(vendor.user.lastName || ''),
            email: String(vendor.user.email || ''),
            phone: String(vendor.user.phone || '')
          } : null,
          services: Array.isArray(vendor.services) ? vendor.services.map((s: any) => ({
            id: String(s.id || ''),
            name: String(s.name || ''),
            price: typeof s.price === 'number' ? Number(s.price) : (typeof s.price === 'string' ? parseFloat(s.price) || 0 : 0),
            isActive: Boolean(s.isActive !== undefined ? s.isActive : true)
          })) : [],
          products: Array.isArray(vendor.products) ? vendor.products.map((p: any) => ({
            id: String(p.id || ''),
            name: String(p.name || ''),
            price: typeof p.price === 'number' ? Number(p.price) : (typeof p.price === 'string' ? parseFloat(p.price) || 0 : 0),
            isActive: Boolean(p.isActive !== undefined ? p.isActive : true)
          })) : [],
          employees: Array.isArray(vendor.employees) ? vendor.employees.map((e: any) => ({
            id: String(e.id || ''),
            name: String(e.name || ''),
            role: String(e.role || ''),
            status: String(e.status || 'ACTIVE')
          })) : [],
          serviceCount: Number(vendor.services?.length || 0),
          productCount: Number(vendor.products?.length || 0),
          employeeCount: Number(vendor.employees?.length || 0)
        };
      } catch (error: any) {
        console.error(`⚠️ Error processing pending vendor ${vendor?.id}:`, error?.message || error);
        return {
          id: String(vendor?.id || 'unknown'),
          shopName: String(vendor?.shopName || 'Unknown'),
          description: null,
          address: '',
          city: '',
          state: '',
          zipCode: '',
          status: 'PENDING',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          user: null,
          services: [],
          products: [],
          employees: [],
          serviceCount: 0,
          productCount: 0,
          employeeCount: 0
        };
      }
    });

    res.json({ 
      success: true,
      vendors: vendorsWithInfo,
      count: vendorsWithInfo.length
    });
  } catch (error: any) {
    console.error('❌ Error fetching pending vendors:', error);
    console.error('Error details:', error.message);
    if (error.stack) {
      console.error('Stack trace:', error.stack);
    }
    res.status(500).json({ 
      success: false,
      message: 'Failed to fetch pending vendors',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Get all vendors with comprehensive data (for manager)
router.get('/vendors', protect, async (req: AuthenticatedRequest, res) => {
  try {
    console.log('📋 Fetching all vendors for manager...');
    console.log('🔐 Authenticated user:', req.user?.email, 'Role:', req.user?.role);
    
    const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
    const normalizedStatus = statusParam ? statusParam.toUpperCase() : undefined;
    const whereClause: any = {};
    if (normalizedStatus && normalizedStatus !== 'ALL') {
      whereClause.status = normalizedStatus;
    }

    // Fetch vendors with safe includes
    const vendors = await prisma.vendor.findMany({
      where: whereClause,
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
        products: {
          select: {
            id: true,
            name: true,
            price: true,
            category: true,
            stock: true,
            isActive: true
          }
        },
        employees: {
          select: {
            id: true,
            name: true,
            role: true,
            email: true,
            phone: true,
            specialization: true,
            experience: true,
            status: true
          }
        },
        bookings: {
          where: { status: 'COMPLETED' },
          select: {
            id: true,
            total: true,
            createdAt: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    console.log(`✅ Found ${vendors.length} vendors`);

    const vendorsWithStats = vendors.map((vendor: any) => {
      try {
        const completedBookings = vendor.bookings || [];
        const totalRevenue = completedBookings.reduce((sum: number, booking: any) => {
          const total = booking.total;
          return sum + (typeof total === 'number' ? total : (typeof total === 'string' ? parseFloat(total) || 0 : 0));
        }, 0);

        const createdAt = vendor.createdAt instanceof Date 
          ? vendor.createdAt.toISOString() 
          : (typeof vendor.createdAt === 'string' ? vendor.createdAt : new Date().toISOString());
        const updatedAt = vendor.updatedAt instanceof Date 
          ? vendor.updatedAt.toISOString() 
          : (typeof vendor.updatedAt === 'string' ? vendor.updatedAt : new Date().toISOString());

        return {
          id: String(vendor.id || ''),
          shopName: String(vendor.shopName || 'Unknown'),
          description: vendor.description || null,
          address: String(vendor.address || ''),
          city: String(vendor.city || ''),
          state: String(vendor.state || ''),
          zipCode: String(vendor.zipCode || ''),
          status: String(vendor.status || 'PENDING'),
          createdAt: createdAt,
          updatedAt: updatedAt,
          user: vendor.user ? {
            id: String(vendor.user.id || ''),
            firstName: String(vendor.user.firstName || ''),
            lastName: String(vendor.user.lastName || ''),
            email: String(vendor.user.email || ''),
            phone: String(vendor.user.phone || '')
          } : null,
          services: Array.isArray(vendor.services) ? vendor.services.map((s: any) => ({
            id: String(s.id || ''),
            name: String(s.name || ''),
            price: typeof s.price === 'number' ? Number(s.price) : (typeof s.price === 'string' ? parseFloat(s.price) || 0 : 0),
            duration: typeof s.duration === 'number' ? Number(s.duration) : (typeof s.duration === 'string' ? parseInt(s.duration) || 0 : 0),
            isActive: Boolean(s.isActive !== undefined ? s.isActive : true)
          })) : [],
          products: Array.isArray(vendor.products) ? vendor.products.map((p: any) => ({
            id: String(p.id || ''),
            name: String(p.name || ''),
            price: typeof p.price === 'number' ? Number(p.price) : (typeof p.price === 'string' ? parseFloat(p.price) || 0 : 0),
            category: String(p.category || ''),
            stock: typeof p.stock === 'number' ? Number(p.stock) : (typeof p.stock === 'string' ? parseInt(p.stock) || 0 : 0),
            isActive: Boolean(p.isActive !== undefined ? p.isActive : true)
          })) : [],
          employees: Array.isArray(vendor.employees) ? vendor.employees.map((e: any) => ({
            id: String(e.id || ''),
            name: String(e.name || ''),
            role: String(e.role || ''),
            email: String(e.email || ''),
            phone: String(e.phone || ''),
            specialization: e.specialization ? String(e.specialization) : null,
            experience: typeof e.experience === 'number' ? Number(e.experience) : (typeof e.experience === 'string' ? parseInt(e.experience) || 0 : 0),
            status: String(e.status || 'ACTIVE')
          })) : [],
          stats: {
            totalServices: Number(vendor.services?.length || 0),
            totalProducts: Number(vendor.products?.length || 0),
            totalEmployees: Number(vendor.employees?.length || 0),
            totalBookings: Number(completedBookings.length),
            completedBookings: Number(completedBookings.length),
            totalRevenue: Number(totalRevenue)
          }
        };
      } catch (error: any) {
        console.error(`⚠️ Error processing vendor ${vendor?.id}:`, error?.message || error);
        return {
          id: String(vendor?.id || 'unknown'),
          shopName: String(vendor?.shopName || 'Unknown'),
          description: null,
          address: '',
          city: '',
          state: '',
          zipCode: '',
          status: 'PENDING',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          user: null,
          services: [],
          products: [],
          employees: [],
          stats: {
            totalServices: 0,
            totalProducts: 0,
            totalEmployees: 0,
            totalBookings: 0,
            completedBookings: 0,
            totalRevenue: 0
          }
        };
      }
    });

    res.json({
      success: true,
      vendors: vendorsWithStats,
      count: vendorsWithStats.length
    });
  } catch (error: any) {
    console.error('❌ Error fetching all vendors:', error);
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vendors',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get all vendors with comprehensive data (legacy endpoint)
router.get('/vendors/all', protect, async (req, res) => {
  try {
    console.log('📋 Fetching all vendors...');
    
    // Fetch vendors with safe includes
    const vendors = await prisma.vendor.findMany({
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
          include: {
            categories: {
              include: {
                category: {
                  select: {
                    name: true
                  }
                }
              }
            }
          }
        },
        products: {
          select: {
            id: true,
            name: true,
            category: true,
            price: true,
            stock: true,
            isActive: true,
            description: true
          }
        },
        employees: {
          select: {
            id: true,
            name: true,
            role: true,
            email: true,
            phone: true,
            status: true,
            experience: true
          }
        },
        bookings: {
          select: {
            id: true,
            status: true,
            total: true,
            createdAt: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    console.log(`✅ Found ${vendors.length} vendors`);

    // Fetch reviews separately to avoid potential issues
    const vendorIds = vendors.map(v => v.id);
    const reviewsMap = new Map();
    
    try {
      const reviews = await prisma.review.findMany({
        where: { vendorId: { in: vendorIds } },
        select: {
          id: true,
          vendorId: true,
          rating: true,
          customer: {
            select: {
              firstName: true,
              lastName: true
            }
          }
        }
      });

      // Group reviews by vendorId
      reviews.forEach(review => {
        if (!reviewsMap.has(review.vendorId)) {
          reviewsMap.set(review.vendorId, []);
        }
        reviewsMap.get(review.vendorId).push(review);
      });
    } catch (reviewError) {
      console.warn('⚠️ Could not fetch reviews:', reviewError);
      // Continue without reviews
    }

    // Calculate comprehensive stats for each vendor
    const vendorsWithStats = vendors.map(vendor => {
      try {
        const allBookings = vendor.bookings || [];
        const completedBookings = allBookings.filter(b => b.status === 'COMPLETED');
        const totalRevenue = completedBookings.reduce((sum, booking) => {
          const total = booking.total || 0;
          return sum + (typeof total === 'number' ? total : Number(total) || 0);
        }, 0);

        const vendorReviews = reviewsMap.get(vendor.id) || [];
        const averageRating = vendorReviews.length > 0
          ? vendorReviews.reduce((sum: number, review: any) => {
              const rating = review.rating || 0;
              return sum + (typeof rating === 'number' ? rating : Number(rating) || 0);
            }, 0) / vendorReviews.length
          : 0;

        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();

        return {
          id: vendor.id,
          shopName: vendor.shopName,
          description: vendor.description || null,
          address: vendor.address || '',
          city: vendor.city || '',
          state: vendor.state || '',
          zipCode: vendor.zipCode || '',
          status: vendor.status,
          createdAt: vendor.createdAt,
          updatedAt: vendor.updatedAt,
          user: vendor.user ? {
            id: vendor.user.id,
            firstName: vendor.user.firstName || '',
            lastName: vendor.user.lastName || '',
            email: vendor.user.email || '',
            phone: vendor.user.phone || null
          } : null,
          services: (vendor.services || []).map((service: any) => ({
            id: service.id,
            name: service.name || '',
            description: service.description || null,
            price: typeof service.price === 'number' ? service.price : Number(service.price) || 0,
            duration: service.duration || 0,
            isActive: service.isActive !== undefined ? service.isActive : true,
            category: service.categories && service.categories.length > 0 && service.categories[0].category
              ? service.categories[0].category.name
              : 'Other'
          })),
          products: (vendor.products || []).map((product: any) => ({
            id: product.id,
            name: product.name || '',
            category: product.category || '',
            price: typeof product.price === 'number' ? product.price : Number(product.price) || 0,
            stock: product.stock || 0,
            isActive: product.isActive !== undefined ? product.isActive : true,
            description: product.description || null
          })),
          employees: (vendor.employees || []).map((employee: any) => ({
            id: employee.id,
            name: employee.name || '',
            role: employee.role || '',
            email: employee.email || '',
            phone: employee.phone || '',
            status: employee.status || 'ACTIVE',
            experience: employee.experience || 0
          })),
          stats: {
            totalBookings: allBookings.length,
            completedBookings: completedBookings.length,
            pendingBookings: allBookings.filter((b: any) => b.status === 'PENDING').length,
            totalRevenue: totalRevenue,
            monthlyRevenue: completedBookings
              .filter((b: any) => {
                try {
                  const bookingDate = new Date(b.createdAt);
                  return bookingDate.getMonth() === currentMonth && 
                         bookingDate.getFullYear() === currentYear;
                } catch {
                  return false;
                }
              })
              .reduce((sum: number, booking: any) => {
                const total = booking.total || 0;
                return sum + (typeof total === 'number' ? total : Number(total) || 0);
              }, 0),
            averageRating: Math.round(averageRating * 10) / 10,
            totalReviews: vendorReviews.length,
            totalServices: vendor.services?.length || 0,
            totalProducts: vendor.products?.length || 0,
            totalEmployees: vendor.employees?.length || 0,
            activeServices: vendor.services?.filter((s: any) => s.isActive).length || 0
          }
        };
      } catch (vendorError) {
        console.error(`❌ Error processing vendor ${vendor.id}:`, vendorError);
        // Return basic vendor info even if stats calculation fails
        return {
          id: vendor.id,
          shopName: vendor.shopName || '',
          description: vendor.description || null,
          address: vendor.address || '',
          city: vendor.city || '',
          state: vendor.state || '',
          zipCode: vendor.zipCode || '',
          status: vendor.status,
          createdAt: vendor.createdAt,
          updatedAt: vendor.updatedAt,
          user: vendor.user || null,
          services: [],
          products: [],
          employees: [],
          stats: {
            totalBookings: 0,
            completedBookings: 0,
            pendingBookings: 0,
            totalRevenue: 0,
            monthlyRevenue: 0,
            averageRating: 0,
            totalReviews: 0,
            totalServices: 0,
            totalProducts: 0,
            totalEmployees: 0,
            activeServices: 0
          }
        };
      }
    });

    res.json({ 
      success: true,
      vendors: vendorsWithStats,
      count: vendorsWithStats.length
    });
  } catch (error: any) {
    console.error('❌ Error fetching all vendors:', error);
    console.error('Error details:', error.message);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      success: false,
      message: 'Failed to fetch vendors',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get approved vendors (vendors approved by this manager)
router.get('/vendors/approved', protect, async (req, res) => {
  try {
    console.log('📋 Fetching approved vendors...');
    
    // Note: In current schema, we don't track which manager approved which vendor
    // So we'll return all approved vendors. If needed, we can add approvedBy field later.
    const vendors = await prisma.vendor.findMany({
      where: { status: 'APPROVED' },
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
            isActive: true
          }
        },
        products: {
          select: {
            id: true,
            name: true,
            price: true,
            isActive: true
          }
        },
        employees: {
          select: {
            id: true,
            name: true,
            role: true,
            status: true
          }
        }
      },
      orderBy: { updatedAt: 'desc' } // Most recently approved first
    });

    console.log(`✅ Found ${vendors.length} approved vendors`);

    const vendorsWithInfo = vendors.map(vendor => ({
      id: vendor.id,
      shopName: vendor.shopName,
      description: vendor.description || null,
      address: vendor.address || '',
      city: vendor.city || '',
      state: vendor.state || '',
      zipCode: vendor.zipCode || '',
      status: vendor.status,
      createdAt: vendor.createdAt,
      updatedAt: vendor.updatedAt,
      user: vendor.user || null,
      services: vendor.services || [],
      products: vendor.products || [],
      employees: vendor.employees || [],
      serviceCount: vendor.services?.length || 0,
      productCount: vendor.products?.length || 0,
      employeeCount: vendor.employees?.length || 0
    }));

    res.json({ 
      success: true,
      vendors: vendorsWithInfo,
      count: vendorsWithInfo.length
    });
  } catch (error: any) {
    console.error('❌ Error fetching approved vendors:', error);
    console.error('Error details:', error.message);
    if (error.stack) {
      console.error('Stack trace:', error.stack);
    }
    res.status(500).json({ 
      success: false,
      message: 'Failed to fetch approved vendors',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Get vendor details with comprehensive information
router.get('/vendors/:id/details', protect, async (req, res) => {
  try {
    const { id } = req.params;
    console.log(`📋 Fetching vendor details for: ${id}`);

    const vendor = await prisma.vendor.findUnique({
      where: { id },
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
          include: {
            categories: {
              include: {
                category: {
                  select: {
                    name: true
                  }
                }
              }
            }
          },
          orderBy: { createdAt: 'desc' }
        },
        products: {
          orderBy: { createdAt: 'desc' }
        },
        employees: {
          orderBy: { createdAt: 'desc' }
        },
        bookings: {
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
                    price: true
                  }
                }
              },
              orderBy: { createdAt: 'desc' },
              take: 10
            }
          },
          orderBy: { createdAt: 'desc' },
          take: 50
        }
      }
    });

    if (!vendor) {
      return res.status(404).json({ 
        success: false,
        message: 'Vendor not found' 
      });
    }

    // Fetch reviews separately
    let reviews: any[] = [];
    try {
      reviews = await prisma.review.findMany({
        where: { vendorId: id },
        include: {
          customer: {
            select: {
              firstName: true,
              lastName: true
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      });
    } catch (reviewError) {
      console.warn('⚠️ Could not fetch reviews:', reviewError);
    }

    // Calculate comprehensive statistics with error handling
    const allBookings = vendor.bookings || [];
    const completedBookings = allBookings.filter((b: any) => b.status === 'COMPLETED');
    const totalRevenue = completedBookings.reduce((sum: number, booking: any) => {
      const total = booking.total || 0;
      return sum + (typeof total === 'number' ? total : Number(total) || 0);
    }, 0);
    
    const currentMonth = new Date();
    currentMonth.setDate(1);
    currentMonth.setHours(0, 0, 0, 0);
    
    const monthlyRevenue = completedBookings
      .filter((b: any) => {
        try {
          return new Date(b.createdAt) >= currentMonth;
        } catch {
          return false;
        }
      })
      .reduce((sum: number, booking: any) => {
        const total = booking.total || 0;
        return sum + (typeof total === 'number' ? total : Number(total) || 0);
      }, 0);

    const averageRating = reviews.length > 0
      ? reviews.reduce((sum: number, review: any) => {
          const rating = review.rating || 0;
          return sum + (typeof rating === 'number' ? rating : Number(rating) || 0);
        }, 0) / reviews.length
      : 0;

    const vendorDetails = {
      id: vendor.id,
      shopName: vendor.shopName,
      description: vendor.description || null,
      address: vendor.address || '',
      city: vendor.city || '',
      state: vendor.state || '',
      zipCode: vendor.zipCode || '',
      status: vendor.status,
      createdAt: vendor.createdAt,
      updatedAt: vendor.updatedAt,
      user: vendor.user ? {
        id: vendor.user.id,
        firstName: vendor.user.firstName || '',
        lastName: vendor.user.lastName || '',
        email: vendor.user.email || '',
        phone: vendor.user.phone || null
      } : null,
      services: (vendor.services || []).map((service: any) => ({
        id: service.id,
        name: service.name || '',
        description: service.description || null,
        price: typeof service.price === 'number' ? service.price : Number(service.price) || 0,
        duration: service.duration || 0,
        isActive: service.isActive !== undefined ? service.isActive : true,
        createdAt: service.createdAt,
        category: service.categories && service.categories.length > 0 && service.categories[0].category
          ? service.categories[0].category.name
          : 'Other'
      })),
      products: (vendor.products || []).map((product: any) => ({
        id: product.id,
        name: product.name || '',
        category: product.category || '',
        price: typeof product.price === 'number' ? product.price : Number(product.price) || 0,
        stock: product.stock || 0,
        isActive: product.isActive !== undefined ? product.isActive : true,
        description: product.description || null
      })),
      employees: (vendor.employees || []).map((employee: any) => ({
        id: employee.id,
        name: employee.name || '',
        role: employee.role || '',
        email: employee.email || '',
        phone: employee.phone || '',
        status: employee.status || 'ACTIVE',
        experience: employee.experience || 0
      })),
      bookings: (vendor.bookings || []).map((booking: any) => ({
        id: booking.id,
        customer: booking.customer || null,
        scheduledDate: booking.scheduledDate || '',
        scheduledTime: booking.scheduledTime || '',
        status: booking.status || 'PENDING',
        total: typeof booking.total === 'number' ? booking.total : Number(booking.total) || 0,
        bookingType: booking.bookingType || 'SALON',
        items: (booking.items || []).map((item: any) => ({
          service: item.service || null,
          quantity: item.quantity || 1,
          price: typeof item.price === 'number' ? item.price : Number(item.price) || 0
        })),
        createdAt: booking.createdAt
      })),
      reviews: reviews.map((review: any) => ({
        id: review.id,
        rating: typeof review.rating === 'number' ? review.rating : Number(review.rating) || 0,
        comment: review.comment || null,
        customer: review.customer || null,
        createdAt: review.createdAt
      })),
      stats: {
        totalBookings: allBookings.length,
        completedBookings: completedBookings.length,
        pendingBookings: allBookings.filter((b: any) => b.status === 'PENDING').length,
        cancelledBookings: allBookings.filter((b: any) => b.status === 'CANCELLED').length,
        totalRevenue: totalRevenue,
        monthlyRevenue: monthlyRevenue,
        averageRating: Math.round(averageRating * 10) / 10,
        totalReviews: reviews.length,
        totalServices: vendor.services?.length || 0,
        activeServices: vendor.services?.filter((s: any) => s.isActive).length || 0,
        totalProducts: vendor.products?.length || 0,
        activeProducts: vendor.products?.filter((p: any) => p.isActive).length || 0,
        totalEmployees: vendor.employees?.length || 0,
        activeEmployees: vendor.employees?.filter((e: any) => e.status === 'ACTIVE').length || 0
      }
    };

    res.json({ 
      success: true,
      vendor: vendorDetails 
    });
  } catch (error: any) {
    console.error('❌ Error fetching vendor details:', error);
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      success: false,
      message: 'Failed to fetch vendor details',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

const approveVendorHandler = async (req: express.Request, res: express.Response) => {
  try {
    const { id } = req.params;
    console.log(`📋 Approving vendor: ${id}`);

    // Get vendor with user info for email notification
    const vendor = await prisma.vendor.findUnique({
      where: { id },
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
    });

    if (!vendor) {
      return res.status(404).json({ 
        success: false,
        message: 'Vendor not found' 
      });
    }

    if (!vendor.user) {
      return res.status(400).json({ 
        success: false,
        message: 'Vendor user information not found' 
      });
    }

    // Update vendor status
    const previousStatus = vendor.status;
    const updatedVendor = await prisma.vendor.update({
      where: { id },
      data: {
        status: 'APPROVED',
        rejectionReason: null,
      }
    });

    // Create audit log for vendor approval (non-blocking)
    try {
      await prisma.auditLog.create({
        data: {
          userId: vendor.user.id,
          action: 'VENDOR_APPROVED',
          resource: 'VENDOR',
          resourceId: vendor.id,
          oldData: JSON.stringify({ status: previousStatus }),
          newData: JSON.stringify({ status: 'APPROVED' })
        }
      });
    } catch (auditError: any) {
      console.error('⚠️ Failed to create audit log for vendor approval:', auditError?.message || auditError);
      // Don't block approval if audit log fails
    }

    // Send approval email (non-blocking)
    sendVendorApprovalNotification({
      email: vendor.user.email,
      shopName: vendor.shopName,
      ownerName: `${vendor.user.firstName} ${vendor.user.lastName}`.trim(),
    }).catch((emailError: any) => {
      console.error('⚠️ Failed to send approval email:', emailError?.message || emailError);
    });

    console.log(`✅ Vendor ${id} approved successfully`);

    res.json({ 
      success: true,
      message: 'Vendor approved successfully', 
      vendor: updatedVendor 
    });
  } catch (error: any) {
    console.error('❌ Error approving vendor:', error);
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      success: false,
      message: 'Failed to approve vendor',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
};

router.patch('/vendors/:id/approve', protect, approveVendorHandler);
router.patch('/vendor/:id/approve', protect, approveVendorHandler);

const rejectVendorHandler = async (req: express.Request, res: express.Response) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    console.log(`📋 Rejecting vendor: ${id}`);

    // Get vendor with user info for email notification
    const vendor = await prisma.vendor.findUnique({
      where: { id },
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
    });

    if (!vendor) {
      return res.status(404).json({ 
        success: false,
        message: 'Vendor not found' 
      });
    }

    if (!vendor.user) {
      return res.status(400).json({ 
        success: false,
        message: 'Vendor user information not found' 
      });
    }

    // Update vendor status
    const previousStatus = vendor.status;
    const updatedVendor = await prisma.vendor.update({
      where: { id },
      data: {
        status: 'REJECTED',
        rejectionReason: reason || null,
      }
    });

    // Create audit log for vendor rejection (non-blocking)
    try {
      await prisma.auditLog.create({
        data: {
          userId: vendor.user.id,
          action: 'VENDOR_REJECTED',
          resource: 'VENDOR',
          resourceId: vendor.id,
          oldData: JSON.stringify({ status: previousStatus }),
          newData: JSON.stringify({ status: 'REJECTED', reason: reason || '' })
        }
      });
    } catch (auditError) {
      console.error('⚠️ Failed to create audit log for vendor rejection:', auditError);
      // Don't block rejection if audit log fails
    }

    // Send rejection email (non-blocking)
    sendVendorRejectionNotification({
      email: vendor.user.email,
      shopName: vendor.shopName,
      ownerName: `${vendor.user.firstName} ${vendor.user.lastName}`.trim(),
      reason: reason || '',
    }).catch((emailError: any) => {
      console.error('⚠️ Failed to send rejection email:', emailError?.message || emailError);
    });

    console.log(`✅ Vendor ${id} rejected successfully`);

    res.json({ 
      success: true,
      message: 'Vendor rejected successfully', 
      vendor: updatedVendor 
    });
  } catch (error: any) {
    console.error('❌ Error rejecting vendor:', error);
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      success: false,
      message: 'Failed to reject vendor',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
};

router.patch('/vendors/:id/reject', protect, rejectVendorHandler);
router.patch('/vendor/:id/reject', protect, rejectVendorHandler);

// Get all appointments
router.get('/appointments', protect, async (req, res) => {
  try {
    const { status, serviceType, limit = 50 } = req.query;

    const whereClause: any = {};

    if (status && status !== 'all') {
      whereClause.status = status;
    }

    if (serviceType && serviceType !== 'all') {
      whereClause.serviceType = serviceType;
    }

    const appointments = await prisma.booking.findMany({
      where: whereClause,
      include: {
        customer: true,
        vendor: true,
        items: {
          include: { service: true }
        }
      },
      orderBy: { scheduledDate: 'desc' },
      take: parseInt(limit as string)
    });

    res.json({ appointments });
  } catch (error) {
    console.error('Error fetching appointments:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Update appointment status
router.patch('/appointments/:appointmentId/status', protect, async (req, res) => {
  try {
    const { appointmentId } = req.params;
    const { status } = req.body;

    const appointment = await prisma.booking.update({
      where: { id: appointmentId },
      data: { status }
    });

    res.json({ message: 'Appointment status updated successfully', appointment });
  } catch (error) {
    console.error('Error updating appointment status:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Get reports data
router.get('/reports', protect, async (req, res) => {
  try {
    const { range = 'month' } = req.query;

    // Calculate date range
    const now = new Date();
    let startDate: Date;
    
    switch (range) {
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

    // Get vendor stats
    const totalVendors = await prisma.vendor.count();
    const activeVendors = await prisma.vendor.count({ where: { status: 'APPROVED' } });
    const pendingVendors = await prisma.vendor.count({ where: { status: { in: ['PENDING', 'PENDING_APPROVAL'] } } });

    // Get appointment stats
    const totalAppointments = await prisma.booking.count();
    const completedAppointments = await prisma.booking.count({ where: { status: 'COMPLETED' } });
    const pendingAppointments = await prisma.booking.count({ where: { status: 'PENDING' } });

    // Get revenue stats
    const totalRevenue = await prisma.booking.aggregate({
      where: { status: 'COMPLETED' },
      _sum: { total: true }
    });

    const monthlyRevenue = await prisma.booking.aggregate({
      where: {
        status: 'COMPLETED',
        createdAt: {
          gte: startDate,
          lte: now
        }
      },
      _sum: { total: true }
    });

    // Get customer count
    const totalCustomers = await prisma.user.count({ where: { role: 'CUSTOMER' } });

    const stats = {
      totalVendors,
      activeVendors,
      pendingVendors,
      totalAppointments,
      completedAppointments,
      pendingAppointments,
      totalRevenue: totalRevenue._sum.total || 0,
      monthlyRevenue: monthlyRevenue._sum.total || 0,
      averageRating: 4.6, // Mock data
      totalCustomers
    };

    // Get vendor performance data
    const vendors = await prisma.vendor.findMany({
      where: { status: 'APPROVED' },
      include: {
        bookings: {
          where: { status: 'COMPLETED' }
        }
      }
    });

    const vendorPerformance = vendors.map(vendor => ({
      id: vendor.id,
      shopName: vendor.shopName,
      // businessType not in schema; omit or compute if needed
      totalBookings: vendor.bookings.length,
      completedBookings: vendor.bookings.length,
      totalRevenue: vendor.bookings.reduce((sum, booking) => sum + booking.total, 0),
      averageRating: 4.5, // Mock data
      totalReviews: Math.floor(vendor.bookings.length * 0.8) // Mock data
    })).sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, 10);

    // Mock monthly data for chart
    const monthlyData = [
      { month: 'Jan', vendors: Math.floor(totalVendors * 0.6), appointments: Math.floor(totalAppointments * 0.3), revenue: Math.floor((totalRevenue._sum.total || 0) * 0.2) },
      { month: 'Feb', vendors: Math.floor(totalVendors * 0.7), appointments: Math.floor(totalAppointments * 0.35), revenue: Math.floor((totalRevenue._sum.total || 0) * 0.25) },
      { month: 'Mar', vendors: Math.floor(totalVendors * 0.75), appointments: Math.floor(totalAppointments * 0.3), revenue: Math.floor((totalRevenue._sum.total || 0) * 0.23) },
      { month: 'Apr', vendors: Math.floor(totalVendors * 0.8), appointments: Math.floor(totalAppointments * 0.35), revenue: Math.floor((totalRevenue._sum.total || 0) * 0.26) },
      { month: 'May', vendors: Math.floor(totalVendors * 0.85), appointments: Math.floor(totalAppointments * 0.37), revenue: Math.floor((totalRevenue._sum.total || 0) * 0.27) },
      { month: 'Jun', vendors: totalVendors, appointments: totalAppointments, revenue: totalRevenue._sum.total || 0 }
    ];

    res.json({
      stats,
      vendorPerformance,
      monthlyData
    });
  } catch (error) {
    console.error('Error fetching reports data:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Get manager profile
router.get('/profile', protect, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const manager = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    });

    if (!manager) {
      return res.status(404).json({ message: 'Manager not found' });
    }

    const [totalVendorsManaged, totalCustomersManaged, totalAppointmentsManaged] = await Promise.all([
      prisma.vendor.count({ where: { status: 'APPROVED' } }),
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.booking.count(),
    ]);

    res.json({
      firstName: manager.firstName,
      lastName: manager.lastName,
      email: manager.email,
      phone: manager.phone,
      role: manager.role,
      createdAt: manager.createdAt,
      totalVendorsManaged,
      totalCustomersManaged,
      totalAppointmentsManaged,
    });
  } catch (error) {
    console.error('Error fetching manager profile:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Update manager profile
router.put('/profile', protect, async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { firstName, lastName, phone } = req.body;

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        firstName: firstName ?? undefined,
        lastName: lastName ?? undefined,
        phone: phone ?? null,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    });

    res.json({
      message: 'Profile updated successfully',
      profile: updated,
    });
  } catch (error) {
    console.error('Error updating manager profile:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

export default router;
