/**
 * Script to check vendors in the database
 * Run with: npx ts-node src/scripts/check-vendors.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function checkVendors() {
  try {
    console.log('🔍 Checking vendors in database...\n');

    // Count all vendors
    const totalVendors = await prisma.vendor.count();
    console.log(`📊 Total Vendors: ${totalVendors}`);

    if (totalVendors === 0) {
      console.log('\n⚠️  No vendors found in the database!');
      console.log('💡 Please register a vendor first at: http://localhost:3003/register');
      console.log('   Or run the seed script: npx ts-node src/scripts/seed-test-vendor.ts');
      return;
    }

    // Count by status
    const pendingVendors = await prisma.vendor.count({ where: { status: 'PENDING' } });
    const approvedVendors = await prisma.vendor.count({ where: { status: 'APPROVED' } });
    const rejectedVendors = await prisma.vendor.count({ where: { status: 'REJECTED' } });

    console.log(`\n📋 Vendors by Status:`);
    console.log(`   PENDING: ${pendingVendors}`);
    console.log(`   APPROVED: ${approvedVendors}`);
    console.log(`   REJECTED: ${rejectedVendors}`);

    // Get all vendors with details
    const vendors = await prisma.vendor.findMany({
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    console.log(`\n📝 Vendor Details:\n`);
    vendors.forEach((vendor, index) => {
      console.log(`${index + 1}. ${vendor.shopName}`);
      console.log(`   ID: ${vendor.id}`);
      console.log(`   Status: ${vendor.status}`);
      console.log(`   Owner: ${vendor.user?.firstName} ${vendor.user?.lastName}`);
      console.log(`   Email: ${vendor.user?.email}`);
      console.log(`   Created: ${vendor.createdAt.toISOString()}`);
      console.log(`   Address: ${vendor.address || 'N/A'}, ${vendor.city || 'N/A'}, ${vendor.state || 'N/A'}`);
      console.log('');
    });

    // Test API endpoint
    console.log('🧪 To test the API endpoint, run:');
    console.log('   GET http://localhost:3001/api/manager/vendors/pending');
    console.log('   With Authorization header: Bearer <your-manager-token>\n');

  } catch (error: any) {
    console.error('❌ Error checking vendors:', error.message);
    console.error(error.stack);
  } finally {
    await prisma.$disconnect();
  }
}

checkVendors()
  .then(() => {
    console.log('✅ Check completed');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Check failed:', error);
    process.exit(1);
  });

