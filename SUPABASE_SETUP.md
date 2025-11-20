# Supabase Setup Instructions

## Required Tables and Columns

To fix the Admin Dashboard data fetching, ensure your Supabase database has the following tables with the correct column names:

### 1. `users` Table
Required columns:
- `id` (text/uuid, primary key)
- `role` (text) - Values: 'ADMIN', 'MANAGER', 'VENDOR', 'CUSTOMER'
- `status` (text) - Values: 'ACTIVE', 'SUSPENDED', 'PENDING'
- `first_name` (text, nullable)
- `last_name` (text, nullable)
- `email` (text, unique)
- `phone` (text, nullable)
- `created_at` (timestamp)
- `updated_at` (timestamp)

### 2. `vendors` Table
Required columns:
- `id` (text/uuid, primary key)
- `user_id` (text/uuid, foreign key to users.id)
- `status` (text) - Values: 'PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'
- `shopname` (text)
- `created_at` (timestamp)
- `updated_at` (timestamp)

### 3. `bookings` Table
Required columns:
- `id` (text/uuid, primary key)
- `customer_id` (text/uuid, foreign key to users.id)
- `vendor_id` (text/uuid, nullable, foreign key to vendors.id)
- `status` (text) - Values: 'PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', etc.
- `total` (numeric/decimal)
- `created_at` (timestamp)
- `updated_at` (timestamp)
- **Optional but recommended:** `booking_type` (text) - Values: 'AT_HOME', 'SALON_VISIT'

### 4. `payments` Table
Required columns:
- `id` (text/uuid, primary key)
- `amount` (numeric/decimal)
- `status` (text) - Values: 'PENDING', 'COMPLETED', 'FAILED', 'REFUNDED'
- `refund_amount` (numeric/decimal, nullable)
- `created_at` (timestamp)
- `updated_at` (timestamp)

### 5. `reviews` Table
Required columns:
- `id` (text/uuid, primary key)
- `rating` (integer) - Values: 1-5
- `created_at` (timestamp)

### 6. `service_catalog` Table (NEW - For At-Home Services)
Required columns:
- `id` (text/uuid, primary key)
- `slug` (text, unique)
- `name` (text)
- `description` (text, nullable)
- `duration` (integer) - Duration in minutes
- `customer_price` (numeric/decimal)
- `vendor_payout` (numeric/decimal)
- `category` (text, nullable)
- `icon` (text, nullable)
- `allows_products` (boolean, default false)
- `is_active` (boolean, default true)
- `created_at` (timestamp)
- `updated_at` (timestamp)

### 7. `product_catalog` Table (NEW - For At-Home Products)
Required columns:
- `id` (text/uuid, primary key)
- `slug` (text, unique)
- `name` (text)
- `description` (text, nullable)
- `category` (text, nullable)
- `image` (text, nullable) - URL to product image
- `customer_price` (numeric/decimal)
- `vendor_payout` (numeric/decimal)
- `sku` (text, nullable) - Stock keeping unit
- `is_active` (boolean, default true)
- `created_at` (timestamp)
- `updated_at` (timestamp)

## SQL Scripts to Create Missing Tables

Run these in your Supabase SQL Editor:

### Create service_catalog table:
```sql
CREATE TABLE IF NOT EXISTS service_catalog (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  duration INTEGER DEFAULT 60,
  customer_price NUMERIC NOT NULL,
  vendor_payout NUMERIC NOT NULL,
  category TEXT,
  icon TEXT,
  allows_products BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_catalog_slug ON service_catalog(slug);
CREATE INDEX IF NOT EXISTS idx_service_catalog_is_active ON service_catalog(is_active);
```

### Create product_catalog table:
```sql
CREATE TABLE IF NOT EXISTS product_catalog (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,
  image TEXT,
  customer_price NUMERIC NOT NULL,
  vendor_payout NUMERIC NOT NULL,
  sku TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_catalog_slug ON product_catalog(slug);
CREATE INDEX IF NOT EXISTS idx_product_catalog_is_active ON product_catalog(is_active);
```

### Add booking_type column to bookings (if missing):
```sql
ALTER TABLE bookings 
ADD COLUMN IF NOT EXISTS booking_type TEXT DEFAULT 'AT_HOME';

CREATE INDEX IF NOT EXISTS idx_bookings_booking_type ON bookings(booking_type);
```

## Row Level Security (RLS) Policies

Make sure to set up RLS policies to allow:
- **Admin users** to read/write all data
- **Managers** to read bookings and assign employees
- **Customers** to read active services/products and create bookings

Example RLS policy for service_catalog (allow public read for active services):
```sql
-- Allow anyone to read active services
CREATE POLICY "Allow public read active services" ON service_catalog
  FOR SELECT
  USING (is_active = true);

-- Allow admins to manage services
CREATE POLICY "Allow admin full access" ON service_catalog
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM users 
      WHERE users.id = auth.uid() 
      AND users.role = 'ADMIN'
    )
  );
```

## Verification

After creating the tables, verify they exist:
```sql
-- Check if tables exist
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
AND table_name IN ('service_catalog', 'product_catalog', 'bookings', 'users', 'vendors', 'payments', 'reviews');

-- Check bookings table columns
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'bookings';
```

## Next Steps

1. Run the SQL scripts above in Supabase SQL Editor
2. Refresh the Admin Dashboard
3. The dashboard should now fetch data successfully
4. If you still see errors, check the browser console for specific column name mismatches

