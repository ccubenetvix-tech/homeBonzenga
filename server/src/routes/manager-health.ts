/**
 * Manager Health Check Route
 * This helps debug connection issues
 */
import express from 'express';
import { PrismaClient } from '@prisma/client';

const router = express.Router();
const prisma = new PrismaClient();

// Health check endpoint
router.get('/health', async (req, res) => {
  try {
    // Test database connection
    const vendorCount = await prisma.vendor.count();
    const userCount = await prisma.user.count();
    
    res.json({
      status: 'OK',
      database: 'connected',
      vendors: vendorCount,
      users: userCount,
      timestamp: new Date().toISOString()
    });
  } catch (error: any) {
    console.error('❌ Health check failed:', error);
    res.status(500).json({
      status: 'ERROR',
      database: 'disconnected',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;

