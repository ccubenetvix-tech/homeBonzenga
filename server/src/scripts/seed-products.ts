import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seedProducts() {
  try {
    console.log('🌱 Seeding products for at-home services...');

    // Get or create a vendor to attach products to
    let vendor = await prisma.vendor.findFirst({
      where: { status: 'APPROVED' }
    });

    if (!vendor) {
      // Try to find any vendor
      vendor = await prisma.vendor.findFirst();
      
      if (!vendor) {
        // Create a default vendor user and vendor record
        const vendorUser = await prisma.user.upsert({
          where: { email: 'products@homebonzenga.com' },
          update: {},
          create: {
            email: 'products@homebonzenga.com',
            firstName: 'Home',
            lastName: 'Bonzenga',
            phone: '+1234567890',
            role: 'VENDOR',
            status: 'ACTIVE',
            password: '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj4J/8K5K5K5K' // hashed password
          }
        });

        vendor = await prisma.vendor.create({
          data: {
            userId: vendorUser.id,
            shopName: 'Home Bonzenga Products',
            description: 'Professional beauty products for at-home services',
            status: 'APPROVED',
            latitude: 0,
            longitude: 0,
            address: '123 Main St',
            city: 'City',
            state: 'State',
            zipCode: '00000'
          }
        });
        console.log('✅ Created default vendor for products');
      }
    }

    console.log(`📦 Using vendor: ${vendor.shopName} (${vendor.id})`);

    // Define products for each service category
    const products = [
      // Hair Care Products
      { name: 'Professional Hair Shampoo', category: 'hair_care', price: 15.99, stock: 100, description: 'Premium salon-quality shampoo for all hair types' },
      { name: 'Hair Conditioner Deep Moisture', category: 'hair_care', price: 16.99, stock: 100, description: 'Intensive conditioning treatment for smooth, silky hair' },
      { name: 'Hair Styling Gel', category: 'hair_care', price: 12.99, stock: 100, description: 'Strong hold styling gel for perfect hairstyles' },
      { name: 'Hair Color Kit Professional', category: 'hair_care', price: 45.99, stock: 50, description: 'Complete hair coloring kit with developer and color' },
      { name: 'Hair Oil Treatment', category: 'hair_care', price: 18.99, stock: 80, description: 'Nourishing hair oil for deep conditioning' },
      { name: 'Hair Spray Finishing', category: 'hair_care', price: 14.99, stock: 90, description: 'Long-lasting hairspray for hold and shine' },
      { name: 'Keratin Treatment Serum', category: 'hair_care', price: 35.99, stock: 60, description: 'Professional keratin smoothing serum' },
      { name: 'Hair Mask Repair', category: 'hair_care', price: 22.99, stock: 70, description: 'Deep repair mask for damaged hair' },
      
      // Skin Care Products
      { name: 'Facial Cleanser Gentle', category: 'skincare', price: 19.99, stock: 100, description: 'Gentle facial cleanser for all skin types' },
      { name: 'Skin Toner Balancing', category: 'skincare', price: 17.99, stock: 100, description: 'pH balancing toner for refreshed skin' },
      { name: 'Face Cream Moisturizer', category: 'skincare', price: 24.99, stock: 90, description: 'Hydrating face cream for daily use' },
      { name: 'Facial Serum Vitamin C', category: 'skincare', price: 32.99, stock: 80, description: 'Brightening vitamin C serum' },
      { name: 'Face Mask Clay', category: 'skincare', price: 18.99, stock: 85, description: 'Deep cleansing clay face mask' },
      { name: 'Skin Lotion Body', category: 'skincare', price: 16.99, stock: 95, description: 'Nourishing body lotion' },
      { name: 'Anti-Aging Cream', category: 'skincare', price: 39.99, stock: 70, description: 'Advanced anti-aging face cream' },
      { name: 'Sunscreen SPF 50', category: 'skincare', price: 21.99, stock: 100, description: 'Broad spectrum sun protection' },
      { name: 'Exfoliating Scrub', category: 'skincare', price: 19.99, stock: 90, description: 'Gentle exfoliating scrub for smooth skin' },
      
      // Makeup Products
      { name: 'Foundation Liquid', category: 'makeup', price: 28.99, stock: 80, description: 'Full coverage liquid foundation' },
      { name: 'Lipstick Professional', category: 'makeup', price: 15.99, stock: 100, description: 'Long-lasting matte lipstick' },
      { name: 'Eye Shadow Palette', category: 'makeup', price: 34.99, stock: 75, description: 'Professional eyeshadow palette with multiple shades' },
      { name: 'Mascara Volume', category: 'makeup', price: 18.99, stock: 90, description: 'Volumizing mascara for dramatic lashes' },
      { name: 'Blush Powder', category: 'makeup', price: 16.99, stock: 85, description: 'Natural-looking powder blush' },
      { name: 'Concealer High Coverage', category: 'makeup', price: 22.99, stock: 80, description: 'Full coverage concealer' },
      { name: 'Makeup Setting Spray', category: 'makeup', price: 19.99, stock: 95, description: 'Long-lasting makeup setting spray' },
      { name: 'Eyebrow Pencil', category: 'makeup', price: 12.99, stock: 100, description: 'Precision eyebrow pencil' },
      { name: 'Lip Gloss Shimmer', category: 'makeup', price: 14.99, stock: 100, description: 'Shimmering lip gloss' },
      
      // Nail Care Products
      { name: 'Nail Polish Base Coat', category: 'nail_care', price: 8.99, stock: 100, description: 'Professional base coat for nail protection' },
      { name: 'Nail Polish Color Set', category: 'nail_care', price: 12.99, stock: 100, description: 'Set of 3 nail polish colors' },
      { name: 'Nail Polish Top Coat', category: 'nail_care', price: 9.99, stock: 100, description: 'High-gloss top coat for shine' },
      { name: 'Gel Nail Polish', category: 'nail_care', price: 15.99, stock: 90, description: 'Long-lasting gel nail polish' },
      { name: 'Nail Art Kit', category: 'nail_care', price: 24.99, stock: 70, description: 'Complete nail art kit with tools' },
      { name: 'Nail File Professional', category: 'nail_care', price: 6.99, stock: 100, description: 'Professional-grade nail file' },
      { name: 'Cuticle Oil', category: 'nail_care', price: 11.99, stock: 95, description: 'Nourishing cuticle oil' },
      { name: 'Acrylic Nail Kit', category: 'nail_care', price: 42.99, stock: 50, description: 'Complete acrylic nail extension kit' },
      { name: 'Nail Strengthener', category: 'nail_care', price: 13.99, stock: 85, description: 'Nail strengthening treatment' },
      { name: 'Manicure Tools Set', category: 'nail_care', price: 19.99, stock: 80, description: 'Professional manicure tools set' },
      
      // Additional Tools & Accessories
      { name: 'Hair Brushes Set', category: 'tools', price: 24.99, stock: 60, description: 'Professional hair styling brushes set' },
      { name: 'Makeup Brushes Set', category: 'tools', price: 29.99, stock: 70, description: 'Complete professional makeup brushes set' },
      { name: 'Hair Dryer Professional', category: 'tools', price: 89.99, stock: 40, description: 'Professional hair dryer with multiple settings' },
      { name: 'Flat Iron Hair', category: 'tools', price: 79.99, stock: 45, description: 'Professional flat iron for straightening' },
      { name: 'Curling Iron', category: 'tools', price: 69.99, stock: 50, description: 'Professional curling iron for waves and curls' }
    ];

    let createdCount = 0;
    let updatedCount = 0;

    for (const productData of products) {
      // Check if product already exists (by name and vendor)
      const existing = await prisma.product.findFirst({
        where: {
          vendorId: vendor.id,
          name: productData.name
        }
      });

      if (existing) {
        // Update existing product
        await prisma.product.update({
          where: { id: existing.id },
          data: {
            price: productData.price,
            stock: productData.stock,
            description: productData.description,
            category: productData.category,
            isActive: true
          }
        });
        updatedCount++;
      } else {
        // Create new product
        await prisma.product.create({
          data: {
            vendorId: vendor.id,
            name: productData.name,
            category: productData.category,
            price: productData.price,
            stock: productData.stock,
            description: productData.description,
            isActive: true,
            rating: 0,
            totalSales: 0
          }
        });
        createdCount++;
      }
    }

    console.log('✅ Products seeded successfully!');
    console.log(`📊 Summary:`);
    console.log(`   - ${createdCount} products created`);
    console.log(`   - ${updatedCount} products updated`);
    console.log(`   - Total: ${products.length} products available`);
    console.log(`\n📦 Product categories:`);
    console.log(`   - Hair Care: ${products.filter(p => p.category === 'hair_care').length} products`);
    console.log(`   - Skin Care: ${products.filter(p => p.category === 'skincare').length} products`);
    console.log(`   - Makeup: ${products.filter(p => p.category === 'makeup').length} products`);
    console.log(`   - Nail Care: ${products.filter(p => p.category === 'nail_care').length} products`);
    console.log(`   - Tools: ${products.filter(p => p.category === 'tools').length} products`);

  } catch (error) {
    console.error('❌ Error seeding products:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the seed function
seedProducts()
  .then(() => {
    console.log('✅ Seeding completed');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  });

