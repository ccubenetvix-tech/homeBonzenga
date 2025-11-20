import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// ==================== PUBLIC GET ENDPOINTS (Customer Access) ====================

// Get all active catalog services (public access)
router.get('/services', async (req, res) => {
  try {
    const { search, includeProducts, showInactive } = req.query;
    
    const where: any = {};
    if (showInactive !== 'true') {
      where.isActive = true;
    }
    
    if (search && typeof search === 'string') {
      const searchLower = search.toLowerCase();
      where.OR = [
        { name: { contains: searchLower } },
        { description: { contains: searchLower } },
      ];
    }

    const services = await prisma.serviceCatalog.findMany({
      where,
      include: includeProducts === 'true' ? {
        products: {
          include: {
            productCatalog: true,
          },
        },
      } : undefined,
      orderBy: { name: 'asc' },
    });

    // Transform to match frontend expected format
    const transformed = services.map((service) => ({
      id: service.id,
      slug: service.slug,
      name: service.name,
      description: service.description,
      duration: service.duration,
      customerPrice: service.customerPrice,
      vendorPayout: service.vendorPayout,
      category: service.category,
      icon: service.icon,
      allowsProducts: service.allowsProducts,
      isActive: service.isActive,
      products: includeProducts === 'true' && service.products
        ? service.products.map((p) => ({
            id: p.id,
            quantity: 1,
            optional: true,
            productCatalog: {
              id: p.productCatalog.id,
              slug: p.productCatalog.slug,
              name: p.productCatalog.name,
              description: p.productCatalog.description,
              category: p.productCatalog.category,
              image: p.productCatalog.image,
              customerPrice: p.productCatalog.customerPrice,
              vendorPayout: p.productCatalog.vendorPayout,
              sku: p.productCatalog.sku,
              isActive: p.productCatalog.isActive,
            },
          }))
        : undefined,
    }));

    res.json({ success: true, data: transformed });
  } catch (error) {
    console.error('Error fetching catalog services:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch services' });
  }
});

// Get all active catalog products (public access)
router.get('/products', async (req, res) => {
  try {
    const { category, search, showInactive } = req.query;
    
    const where: any = {};
    if (showInactive !== 'true') {
      where.isActive = true;
    }
    
    if (category && typeof category === 'string') {
      where.category = category;
    }
    
    if (search && typeof search === 'string') {
      const searchLower = search.toLowerCase();
      where.OR = [
        { name: { contains: searchLower } },
        { description: { contains: searchLower } },
      ];
    }

    const products = await prisma.productCatalog.findMany({
      where,
      orderBy: { name: 'asc' },
    });

    // Transform to match frontend expected format
    const transformed = products.map((product) => ({
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      category: product.category,
      image: product.image,
      customerPrice: product.customerPrice,
      vendorPayout: product.vendorPayout,
      sku: product.sku,
      isActive: product.isActive,
    }));

    res.json({ success: true, data: transformed });
  } catch (error) {
    console.error('Error fetching catalog products:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch products' });
  }
});

// ==================== ADMIN-ONLY ENDPOINTS ====================

// Apply auth middleware only to admin routes
router.use(requireAuth);
router.use(requireRole(['ADMIN']));

const ensureSlug = (value: string | undefined | null) => {
  if (value && value.trim().length > 0) {
    return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  }
  const randomSuffix = Math.random().toString(36).slice(2, 7);
  return `service-${randomSuffix}`;
};

router.post(
  '/services',
  async (req: AuthenticatedRequest, res) => {
    try {
      const {
        name,
        description,
        duration = 60,
        customerPrice,
        vendorPayout,
        category,
        icon,
        allowsProducts = false,
        productIds = [],
        slug,
      } = req.body || {};

      if (!name || typeof customerPrice !== 'number' || typeof vendorPayout !== 'number') {
        return res.status(400).json({
          success: false,
          message: 'name, customerPrice and vendorPayout are required',
        });
      }

      if (vendorPayout > customerPrice) {
        return res.status(400).json({
          success: false,
          message: 'Vendor payout cannot exceed customer price',
        });
      }

      const service = await prisma.serviceCatalog.create({
        data: {
          name,
          slug: ensureSlug(slug || name),
          description: description || null,
          duration: Number(duration) || 60,
          customerPrice,
          vendorPayout,
          category: category || null,
          icon: icon || null,
          allowsProducts: !!allowsProducts,
          isActive: true,
          products: productIds?.length
            ? {
                create: productIds.map((productId: string) => ({
                  productCatalogId: productId,
                })),
              }
            : undefined,
        },
        include: {
          products: {
            include: {
              productCatalog: true,
            },
          },
        },
      });

      res.status(201).json({ success: true, data: service });
    } catch (error) {
      console.error('Error creating service catalog entry:', error);
      res.status(500).json({ success: false, message: 'Failed to create service' });
    }
  }
);

router.put(
  '/services/:id',
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const {
        name,
        description,
        duration,
        customerPrice,
        vendorPayout,
        category,
        icon,
        allowsProducts,
        isActive,
        productIds,
        slug,
      } = req.body || {};

      const service = await prisma.serviceCatalog.update({
        where: { id },
        data: {
          name,
          description,
          duration: duration !== undefined ? Number(duration) : undefined,
          customerPrice,
          vendorPayout,
          category,
          icon,
          allowsProducts,
          isActive,
          slug: slug ? ensureSlug(slug) : undefined,
        },
      });

      if (Array.isArray(productIds)) {
        await prisma.serviceCatalogProduct.deleteMany({
          where: { serviceCatalogId: id },
        });

        if (productIds.length > 0) {
          await prisma.serviceCatalogProduct.createMany({
            data: productIds.map((productId: string) => ({
              serviceCatalogId: id,
              productCatalogId: productId,
            })),
          });
        }
      }

      const refreshed = await prisma.serviceCatalog.findUnique({
        where: { id },
        include: {
          products: {
            include: {
              productCatalog: true,
            },
          },
        },
      });

      res.json({ success: true, data: refreshed });
    } catch (error) {
      console.error('Error updating service catalog entry:', error);
      res.status(500).json({ success: false, message: 'Failed to update service' });
    }
  }
);

router.delete(
  '/services/:id',
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;

      await prisma.serviceCatalogProduct.deleteMany({
        where: { serviceCatalogId: id },
      });

      await prisma.serviceCatalog.delete({
        where: { id },
      });

      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting service catalog entry:', error);
      res.status(500).json({ success: false, message: 'Failed to delete service' });
    }
  }
);

router.post(
  '/products',
  async (req: AuthenticatedRequest, res) => {
    try {
      const {
        name,
        description,
        category,
        image,
        customerPrice,
        vendorPayout,
        sku,
        slug,
        isActive = true,
      } = req.body || {};

      if (!name || typeof customerPrice !== 'number' || typeof vendorPayout !== 'number') {
        return res.status(400).json({
          success: false,
          message: 'name, customerPrice and vendorPayout are required',
        });
      }

      const product = await prisma.productCatalog.create({
        data: {
          name,
          slug: ensureSlug(slug || name),
          description: description || null,
          category: category || null,
          image: image || null,
          customerPrice,
          vendorPayout,
          sku: sku || null,
          isActive: !!isActive,
        },
      });

      res.status(201).json({ success: true, data: product });
    } catch (error) {
      console.error('Error creating catalog product:', error);
      res.status(500).json({ success: false, message: 'Failed to create product' });
    }
  }
);

router.put(
  '/products/:id',
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const {
        name,
        description,
        category,
        image,
        customerPrice,
        vendorPayout,
        sku,
        isActive,
        slug,
      } = req.body || {};

      const product = await prisma.productCatalog.update({
        where: { id },
        data: {
          name,
          description,
          category,
          image,
          customerPrice,
          vendorPayout,
          sku,
          isActive,
          slug: slug ? ensureSlug(slug) : undefined,
        },
      });

      res.json({ success: true, data: product });
    } catch (error) {
      console.error('Error updating catalog product:', error);
      res.status(500).json({ success: false, message: 'Failed to update product' });
    }
  }
);

router.delete(
  '/products/:id',
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;

      await prisma.serviceCatalogProduct.deleteMany({
        where: { productCatalogId: id },
      });

      await prisma.productCatalog.delete({
        where: { id },
      });

      res.json({ success: true });
    } catch (error) {
      console.error('Error deleting catalog product:', error);
      res.status(500).json({ success: false, message: 'Failed to delete product' });
    }
  }
);

export default router;

