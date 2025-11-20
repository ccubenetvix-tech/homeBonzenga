# ⚠️ Backend Server Setup Required

## Problem
The frontend is trying to fetch catalog data from Supabase, but the catalog tables (`service_catalog`, `product_catalog`) don't exist in Supabase. The catalog data is stored in the **backend SQLite database** (Prisma).

## Solution
The `catalogApi.ts` has been updated to fetch from the **backend API** instead of Supabase. However, **you need to start the backend server** for this to work.

## Quick Setup

### 1. Start the Backend Server

Open a terminal in the `server` directory and run:

```bash
cd server
npm install        # Install dependencies (if not done)
npm run generate  # Generate Prisma client (if not done)
npm run migrate   # Create database tables (if not done)
npm run dev       # Start the server
```

### 2. Verify Server is Running

You should see output like:
```
🚀 Server running on port 3001
✅ Database connected successfully
✅ Seeded service catalog with 2 services.
```

### 3. Test the API

Open in browser: `http://localhost:3001/api/catalog/services`

Should return:
```json
{
  "success": true,
  "data": [...]
}
```

### 4. Refresh the Frontend

The frontend should now load services and products from the backend API without Supabase errors.

## What Changed

- **catalogApi.ts**: Updated to fetch from backend API (`http://localhost:3001/api/catalog/services` and `/api/catalog/products`) instead of Supabase
- Falls back to Supabase legacy tables if backend is not available (for backward compatibility)
- Handles errors gracefully

## Environment Variable (Optional)

If your backend server runs on a different port or URL, create a `.env` file in the `frontend` directory:

```env
VITE_API_URL=http://localhost:3001/api
```

## Troubleshooting

### Error: `ERR_CONNECTION_REFUSED`
**Solution:** Start the backend server (see Step 1)

### Error: Port 3001 already in use
**Solution:**
1. Find what's using port 3001
2. Stop that process
3. Restart the server

### Error: No services/products found
**Solution:**
1. Check if server is running
2. Check server logs for errors
3. Verify database exists: `server/prisma/dev.db`
4. Restart the server (will auto-seed data if database is empty)

## Backend API Endpoints

- `GET /api/catalog/services` - Get catalog services
- `GET /api/catalog/products` - Get catalog products
- `POST /api/catalog/services` - Create service (admin only)
- `PUT /api/catalog/services/:id` - Update service (admin only)
- `DELETE /api/catalog/services/:id` - Delete service (admin only)
- Similar endpoints for products

## Next Steps

1. **Start the backend server** (see Step 1)
2. **Verify the server is running** (see Step 2)
3. **Test the API** (see Step 3)
4. **Refresh the frontend** (see Step 4)
5. **Services and products should now load** from the backend

## Notes

- The backend server **must be running** on port 3001 for the frontend to work
- The backend uses **SQLite** (Prisma) for catalog data, not Supabase
- The backend automatically seeds catalog data on first start
- All data is stored in `server/prisma/dev.db`

