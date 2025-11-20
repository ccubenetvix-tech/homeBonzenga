/**
 * Seed script to create a test vendor for manager testing
 * Run with: npx ts-node server/src/scripts/seed-test-vendor.ts
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function seedTestVendor() {
  try {
    console.log('🌱 Seeding test vendor...');

    // Check if test vendor already exists
    const existingVendor = await prisma.user.findUnique({
      where: { email: 'testvendor@example.com' },
      include: { vendor: true }
    });

    if (existingVendor) {
      console.log('✅ Test vendor already exists');
      console.log(`   Vendor ID: ${existingVendor.vendor?.id}`);
      console.log(`   Shop Name: ${existingVendor.vendor?.shopName}`);
      console.log(`   Status: ${existingVendor.vendor?.status}`);
      return;
    }

    // Hash password
    const hashedPassword = await bcrypt.hash('testvendor123', 12);

    // Create user
    const user = await prisma.user.create({
      data: {
        email: 'testvendor@example.com',
        password: hashedPassword,
        firstName: 'Test',
        lastName: 'Vendor',
        phone: '+1234567890',
        role: 'VENDOR',
        status: 'ACTIVE'
      }
    });

    console.log(`✅ Created user: ${user.id}`);

    // Create vendor
    const vendor = await prisma.vendor.create({
      data: {
        userId: user.id,
        shopName: 'Test Beauty Salon',
        description: 'A test vendor for manager approval testing',
        address: '123 Test Street',
        city: 'Test City',
        state: 'Test State',
        zipCode: '12345',
        latitude: 40.7128,
        longitude: -74.0060,
        status: 'PENDING' // Start as PENDING so manager can approve
      }
    });

    console.log(`✅ Created vendor: ${vendor.id}`);
    console.log(`   Shop Name: ${vendor.shopName}`);
    console.log(`   Status: ${vendor.status}`);

    // Create audit log for vendor registration
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'VENDOR_REGISTRATION',
        resource: 'VENDOR',
        resourceId: vendor.id,
        newData: JSON.stringify({
          shopName: vendor.shopName,
          email: user.email,
          status: 'PENDING'
        })
      }
    });

    console.log('✅ Created audit log entry');

    console.log('\n📋 Test Vendor Credentials:');
    console.log('   Email: testvendor@example.com');
    console.log('   Password: testvendor123');
    console.log('   Status: PENDING (needs manager approval)');
    console.log('\n✅ Test vendor seeded successfully!');

  } catch (error: any) {
    console.error('❌ Error seeding test vendor:', error);
    console.error('Error details:', error.message);
    if (error.stack) {
      console.error('Stack trace:', error.stack);
    }
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run seed
seedTestVendor()
  .then(() => {
    console.log('✅ Seed completed');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Seed failed:', error);
    process.exit(1);
  });

