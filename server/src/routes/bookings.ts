import { Router } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';

const router = Router();
const prisma = new PrismaClient();

// Middleware to protect routes (simplified for demo)
const protect = (req: any, res: any, next: any) => {
  if (!req.headers.authorization) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
};

const BOOKING_INCLUDE = {
  customer: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    },
  },
  vendor: {
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
    },
  },
  manager: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  },
  employee: {
    select: {
      id: true,
      name: true,
      role: true,
      phone: true,
      email: true,
      experience: true,
      specialization: true,
    },
  },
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
  events: true,
} as const;

type ProductSelectionInput = {
  productCatalogId?: string;
  id?: string;
  quantity?: number;
};

type ServiceSelectionInput = {
  id: string;
  price?: number;
  quantity?: number;
};

function normaliseProductSelections(
  input?: ProductSelectionInput[] | null
): Array<{ productCatalogId: string; quantity: number }> {
  if (!Array.isArray(input)) {
    return [];
  }

  const totals = new Map<string, number>();
  for (const item of input) {
    const key = (item?.productCatalogId || item?.id || '').trim();
    if (!key) continue;
    const quantity = Math.max(1, Number(item.quantity ?? 1) || 1);
    totals.set(key, (totals.get(key) ?? 0) + quantity);
  }

  return Array.from(totals.entries()).map(([productCatalogId, quantity]) => ({
    productCatalogId,
    quantity,
  }));
}

async function resolveAddressId(
  tx: Prisma.TransactionClient,
  customerId: string,
  providedAddressId?: string,
  addressPayload?: any
): Promise<string> {
  if (providedAddressId) {
    const existing = await tx.address.findFirst({
      where: { id: providedAddressId, userId: customerId },
    });
    if (existing) {
      return existing.id;
    }
  }

  if (addressPayload) {
    const street =
      addressPayload.street ||
      addressPayload.line1 ||
      addressPayload.addressLine1 ||
      addressPayload.address ||
      addressPayload.address1 ||
      '';
    const city =
      addressPayload.city ||
      addressPayload.town ||
      addressPayload.village ||
      addressPayload.locality ||
      '';

    if (street && city) {
      const created = await tx.address.create({
        data: {
          userId: customerId,
          name: addressPayload.name || null,
          type: addressPayload.type || 'HOME',
          street,
          city,
          state: addressPayload.state || addressPayload.stateProvince || '',
          zipCode:
            addressPayload.zipCode ||
            addressPayload.postalCode ||
            addressPayload.zip ||
            '',
          latitude:
            typeof addressPayload.latitude === 'number'
              ? addressPayload.latitude
              : null,
          longitude:
            typeof addressPayload.longitude === 'number'
              ? addressPayload.longitude
              : null,
          isDefault: false,
        },
      });
      return created.id;
    }
  }

  const defaultAddress = await tx.address.findFirst({
    where: { userId: customerId, isDefault: true },
  });

  if (defaultAddress) {
    return defaultAddress.id;
  }

  throw new Error('address_required');
}

function computePlatformRevenue(total: number, vendorPayout?: number | null) {
  const payout = Number(vendorPayout ?? 0);
  const revenue = Number(total ?? 0) - payout;
  const safeRevenue = Number.isFinite(revenue) ? revenue : 0;
  return safeRevenue < 0 ? 0 : safeRevenue;
}

// Create new booking (supports at-home catalog flow and legacy vendor flow)
router.post('/', async (req, res) => {
  try {
    const {
      customerId: bodyCustomerId,
      vendorId: bodyVendorId,
      catalogServiceId,
      catalogServiceIds, // Support array of catalog service IDs
      services,
      productSelections,
      products,
      scheduledDate,
      scheduledTime,
      address,
      addressId,
      notes,
      bookingType,
      paymentMethod = 'ONLINE',
      total: providedTotal,
    } = req.body || {};

    const customerId = (bodyCustomerId || req.user?.id || '').trim();
    if (!customerId) {
      return res.status(400).json({ error: 'customerId is required' });
    }

    if (!scheduledDate || !scheduledTime) {
      return res
        .status(400)
        .json({ error: 'scheduledDate and scheduledTime are required' });
    }

    const bookingDate = new Date(scheduledDate);
    if (Number.isNaN(bookingDate.getTime())) {
      return res.status(400).json({ error: 'Invalid scheduledDate value' });
    }

    const timeString = String(scheduledTime);
    if (!timeString || timeString.length < 3) {
      return res.status(400).json({ error: 'Invalid scheduledTime value' });
    }

    const normalisedProducts = normaliseProductSelections(
      Array.isArray(productSelections) ? productSelections : products
    );

    // Support both single catalogServiceId and array of catalogServiceIds
    const catalogServiceIdsArray = catalogServiceIds 
      ? (Array.isArray(catalogServiceIds) ? catalogServiceIds : [catalogServiceIds])
      : (catalogServiceId ? [catalogServiceId] : []);
    
    const isCatalogFlow = catalogServiceIdsArray.length > 0;
    const resolvedBookingType = (
      bookingType ||
      (isCatalogFlow ? 'AT_HOME' : 'SALON_VISIT')
    )
      .toString()
      .toUpperCase();

    const booking = await prisma.$transaction(async (tx) => {
      const addressIdResolved = await resolveAddressId(
        tx,
        customerId,
        addressId,
        address
      );

      let serviceSubtotal = 0;
      let productSubtotal = 0;
      let vendorPayoutTotal = 0;
      let computedDuration = 0;
      const bookingItemsData: Prisma.BookingItemCreateWithoutBookingInput[] = [];
      const bookingProductsData: Prisma.BookingProductCreateWithoutBookingInput[] = [];

      if (isCatalogFlow) {
        // Handle multiple catalog services
        const serviceCatalogRecords = await tx.serviceCatalog.findMany({
          where: { 
            id: { in: catalogServiceIdsArray.map(id => String(id)) },
            isActive: true 
          },
        });

        if (serviceCatalogRecords.length !== catalogServiceIdsArray.length) {
          throw new Error('catalog_service_not_found');
        }

        // Process each catalog service
        for (const serviceCatalogRecord of serviceCatalogRecords) {
          serviceSubtotal += serviceCatalogRecord.customerPrice;
          vendorPayoutTotal += serviceCatalogRecord.vendorPayout;
          computedDuration += serviceCatalogRecord.duration || 0;

          bookingItemsData.push({
            catalogServiceId: serviceCatalogRecord.id,
            quantity: 1,
            price: serviceCatalogRecord.customerPrice,
            basePrice: serviceCatalogRecord.customerPrice,
            vendorPayout: serviceCatalogRecord.vendorPayout,
            duration: serviceCatalogRecord.duration,
            name: serviceCatalogRecord.name,
            description: serviceCatalogRecord.description,
          });
        }
      } else {
        if (!Array.isArray(services) || services.length === 0) {
          throw new Error('service_selection_required');
        }

        const serviceIds = (services as ServiceSelectionInput[])
          .map((service) => service.id)
          .filter((id) => typeof id === 'string' && id.trim().length > 0);

        if (serviceIds.length === 0) {
          throw new Error('service_selection_required');
        }

        const dbServices = await tx.service.findMany({
          where: { id: { in: serviceIds } },
        });

        if (dbServices.length !== serviceIds.length) {
          throw new Error('service_not_found');
        }

        dbServices.forEach((serviceRecord) => {
          const selection = (services as ServiceSelectionInput[]).find(
            (svc) => svc.id === serviceRecord.id
          );
          const quantity = Math.max(1, Number(selection?.quantity ?? 1) || 1);
          const unitPrice = Number(
            selection?.price ?? serviceRecord.price ?? 0
          );

          serviceSubtotal += unitPrice * quantity;
          computedDuration += (serviceRecord.duration || 0) * quantity;

          bookingItemsData.push({
            serviceId: serviceRecord.id,
            quantity,
            price: unitPrice * quantity,
            basePrice: unitPrice,
            duration: serviceRecord.duration,
            name: serviceRecord.name,
            description: serviceRecord.description,
          });
        });
      }

      if (normalisedProducts.length > 0) {
        const productCatalogRecords = await tx.productCatalog.findMany({
          where: {
            id: { in: normalisedProducts.map((item) => item.productCatalogId) },
            isActive: true,
          },
        });

        if (productCatalogRecords.length !== normalisedProducts.length) {
          throw new Error('product_not_found');
        }

        normalisedProducts.forEach((selection) => {
          const productRecord = productCatalogRecords.find(
            (record) => record.id === selection.productCatalogId
          );
          if (!productRecord) {
            return;
          }
          const quantity = Math.max(1, selection.quantity || 1);
          productSubtotal += productRecord.customerPrice * quantity;
          vendorPayoutTotal += productRecord.vendorPayout * quantity;

          bookingProductsData.push({
            productCatalogId: productRecord.id,
            quantity,
            unitPrice: productRecord.customerPrice,
            vendorPayout: productRecord.vendorPayout,
          });
        });
      }

      const subtotal = serviceSubtotal + productSubtotal;
      const total =
        Number(providedTotal) && Number(providedTotal) > 0
          ? Number(providedTotal)
          : subtotal;
      const duration =
        computedDuration || Number(req.body?.duration) || 60;

      const status = isCatalogFlow ? 'AWAITING_MANAGER' : 'PENDING';
      const vendorId =
        !isCatalogFlow && bodyVendorId ? String(bodyVendorId) : null;

      const bookingRecord = await tx.booking.create({
        data: {
          customerId,
          vendorId,
          managerId: null,
          catalogServiceId: isCatalogFlow && catalogServiceIdsArray.length > 0
            ? String(catalogServiceIdsArray[0]) // Store first service ID for backward compatibility
            : null,
          bookingType: resolvedBookingType,
          status,
          scheduledDate: bookingDate,
          scheduledTime: timeString,
          duration,
          subtotal,
          discount: 0,
          tax: 0,
          total,
          serviceSubtotal,
          productSubtotal,
          vendorPayout: vendorPayoutTotal || null,
          platformRevenue: computePlatformRevenue(total, vendorPayoutTotal),
          includeProducts: bookingProductsData.length > 0,
          addressId: addressIdResolved,
          notes: notes || null,
          managerAssignedAt: null,
          vendorRespondedAt: null,
          beauticianAssignedAt: null,
          customerNotifiedAt: null,
          items:
            bookingItemsData.length > 0
              ? {
                  create: bookingItemsData,
                }
              : undefined,
          products:
            bookingProductsData.length > 0
              ? {
                  create: bookingProductsData,
                }
              : undefined,
          payments: {
            create: [
              {
                userId: customerId,
                amount: total,
                status: total > 0 ? 'COMPLETED' : 'PENDING',
                method: paymentMethod,
              },
            ],
          },
        },
        include: BOOKING_INCLUDE,
      });

      await tx.bookingEvent.create({
        data: {
          bookingId: bookingRecord.id,
          type: 'CREATED',
          data: JSON.stringify({
            createdBy: customerId,
            flow: isCatalogFlow ? 'AT_HOME' : 'DIRECT',
            includeProducts: bookingProductsData.length > 0,
          }),
        },
      });

      return bookingRecord;
    });

    res.status(201).json({
      message: 'Booking created successfully',
      booking,
    });
  } catch (error: any) {
    const message = error?.message || 'Unknown error';
    console.error('Error creating booking:', error);

    if (message === 'address_required') {
      return res.status(400).json({
        error:
          'addressId is required or provide address fields (street, city)',
      });
    }
    if (message === 'catalog_service_not_found') {
      return res.status(404).json({
        error: 'Selected at-home service is no longer available',
      });
    }
    if (message === 'service_selection_required') {
      return res
        .status(400)
        .json({ error: 'Please select at least one service' });
    }
    if (message === 'service_not_found') {
      return res
        .status(404)
        .json({ error: 'One or more selected services are unavailable' });
    }
    if (message === 'product_not_found') {
      return res
        .status(404)
        .json({ error: 'One or more selected products are unavailable' });
    }

    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user's bookings
router.get('/user/:userId', protect, async (req, res) => {
  try {
    const { userId } = req.params;
    const { status, limit = '10', offset = '0' } = req.query as {
      status?: string;
      limit?: string;
      offset?: string;
    };

    const where: Prisma.BookingWhereInput = { customerId: userId };
    if (status) {
      where.status = status as string;
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: BOOKING_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: Number.parseInt(String(limit), 10),
      skip: Number.parseInt(String(offset), 10),
    });

    res.json({ bookings });
  } catch (error) {
    console.error('Error fetching user bookings:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get booking by ID
router.get('/:id', protect, async (req, res) => {
  try {
    const { id } = req.params;

    const booking = await prisma.booking.findUnique({
      where: { id },
      include: BOOKING_INCLUDE,
    });

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    res.json({ booking });
  } catch (error) {
    console.error('Error fetching booking:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update booking status
router.patch('/:id/status', protect, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body as { status?: string };

    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }

    const validStatuses = [
      'PENDING',
      'AWAITING_MANAGER',
      'AWAITING_VENDOR_RESPONSE',
      'AWAITING_BEAUTICIAN',
      'CONFIRMED',
      'IN_PROGRESS',
      'COMPLETED',
      'CANCELLED',
      'REFUNDED',
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const now = new Date();
    const updateData: Prisma.BookingUpdateInput = { status };

    if (status === 'AWAITING_MANAGER') {
      updateData.vendorId = null;
      updateData.managerAssignedAt = null;
      updateData.vendorRespondedAt = null;
      updateData.beauticianAssignedAt = null;
    }
    if (status === 'AWAITING_VENDOR_RESPONSE') {
      updateData.managerAssignedAt = now;
    }
    if (status === 'CONFIRMED') {
      updateData.vendorRespondedAt = now;
    }
    if (status === 'AWAITING_BEAUTICIAN') {
      updateData.vendorRespondedAt = updateData.vendorRespondedAt || now;
    }
    if (status === 'COMPLETED') {
      updateData.customerNotifiedAt = now;
    }

    const booking = await prisma.booking.update({
      where: { id },
      data: updateData,
      include: BOOKING_INCLUDE,
    });

    await prisma.bookingEvent.create({
      data: {
        bookingId: id,
        type: 'STATUS_CHANGED',
        data: JSON.stringify({
          status,
          updatedBy: (req as any)?.user?.id || null,
        }),
      },
    });

    res.json({ booking });
  } catch (error: any) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    console.error('Error updating booking status:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Cancel booking
router.patch('/:id/cancel', protect, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body as { reason?: string };

    const booking = await prisma.booking.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        cancellationReason: reason || 'Cancelled by user',
      },
      include: BOOKING_INCLUDE,
    });

    await prisma.bookingEvent.create({
      data: {
        bookingId: booking.id,
        type: 'CANCELLED',
        data: JSON.stringify({
          reason: reason || null,
          cancelledBy: (req as any)?.user?.id || null,
        }),
      },
    });

    res.json({ booking, message: 'Booking cancelled successfully' });
  } catch (error: any) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    console.error('Error cancelling booking:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get booking statistics for user
router.get('/user/:userId/stats', protect, async (req, res) => {
  try {
    const { userId } = req.params;

    const activeStatuses = [
      'PENDING',
      'AWAITING_MANAGER',
      'AWAITING_VENDOR_RESPONSE',
      'AWAITING_BEAUTICIAN',
      'CONFIRMED',
      'IN_PROGRESS',
    ];

    const [
      activeBookings,
      completedBookings,
      pendingPayments,
      totalBookings,
      awaitingManager,
      awaitingVendor,
      awaitingBeautician,
    ] = await Promise.all([
      prisma.booking.count({
        where: { customerId: userId, status: { in: activeStatuses } },
      }),
      prisma.booking.count({
        where: { customerId: userId, status: 'COMPLETED' },
      }),
      prisma.payment.count({
        where: { userId, status: { in: ['PENDING', 'PROCESSING'] } },
      }),
      prisma.booking.count({ where: { customerId: userId } }),
      prisma.booking.count({
        where: { customerId: userId, status: 'AWAITING_MANAGER' },
      }),
      prisma.booking.count({
        where: { customerId: userId, status: 'AWAITING_VENDOR_RESPONSE' },
      }),
      prisma.booking.count({
        where: { customerId: userId, status: 'AWAITING_BEAUTICIAN' },
      }),
    ]);

    res.json({
      activeBookings,
      completedBookings,
      pendingPayments,
      totalBookings,
      awaitingManager,
      awaitingVendor,
      awaitingBeautician,
    });
  } catch (error) {
    console.error('Error fetching booking stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
