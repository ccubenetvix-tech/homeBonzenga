# SQL Schema Requirements for At-Home Services Workflow

## 📋 Required Tables

Run these SQL scripts in your Supabase SQL Editor to ensure all required tables and columns exist.

### 1. `service_catalog` Table

```sql
CREATE TABLE IF NOT EXISTS service_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  duration INTEGER DEFAULT 60,
  customer_price NUMERIC(10, 2) NOT NULL,
  vendor_payout NUMERIC(10, 2) NOT NULL,
  category TEXT,
  icon TEXT,
  allows_products BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  slug TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for active services
CREATE INDEX IF NOT EXISTS idx_service_catalog_is_active ON service_catalog(is_active);
CREATE INDEX IF NOT EXISTS idx_service_catalog_category ON service_catalog(category);
```

### 2. `product_catalog` Table

```sql
CREATE TABLE IF NOT EXISTS product_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,
  image TEXT,
  customer_price NUMERIC(10, 2) NOT NULL,
  vendor_payout NUMERIC(10, 2) NOT NULL,
  sku TEXT,
  is_active BOOLEAN DEFAULT true,
  slug TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for active products
CREATE INDEX IF NOT EXISTS idx_product_catalog_is_active ON product_catalog(is_active);
CREATE INDEX IF NOT EXISTS idx_product_catalog_category ON product_catalog(category);
```

### 3. `bookings` Table Updates

Ensure the `bookings` table has these columns:

```sql
-- Add booking_type column if it doesn't exist
ALTER TABLE bookings 
ADD COLUMN IF NOT EXISTS booking_type TEXT;

-- Add employee_id column if it doesn't exist (for beautician assignment)
ALTER TABLE bookings 
ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES employees(id);

-- Add manager_id column if it doesn't exist
ALTER TABLE bookings 
ADD COLUMN IF NOT EXISTS manager_id UUID REFERENCES users(id);

-- Create index for booking type and status
CREATE INDEX IF NOT EXISTS idx_bookings_booking_type ON bookings(booking_type);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_employee_id ON bookings(employee_id);
```

### 4. `booking_items` Table

Ensure the `booking_items` table supports catalog services:

```sql
-- Add catalog_service_id column if it doesn't exist
ALTER TABLE booking_items 
ADD COLUMN IF NOT EXISTS catalog_service_id UUID REFERENCES service_catalog(id);

-- Create index
CREATE INDEX IF NOT EXISTS idx_booking_items_catalog_service ON booking_items(catalog_service_id);
```

### 5. `booking_products` Table

```sql
CREATE TABLE IF NOT EXISTS booking_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  product_catalog_id UUID NOT NULL REFERENCES product_catalog(id),
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price NUMERIC(10, 2) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_booking_products_booking_id ON booking_products(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_products_product_catalog_id ON booking_products(product_catalog_id);
```

### 6. `employees` Table

Ensure the `employees` table exists with beautician support:

```sql
CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  role TEXT NOT NULL, -- Should include 'BEAUTICIAN'
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'BUSY', 'INACTIVE'
  specialization TEXT,
  manager_id UUID REFERENCES users(id), -- Manager who hired this beautician
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_employees_role ON employees(role);
CREATE INDEX IF NOT EXISTS idx_employees_status ON employees(status);
CREATE INDEX IF NOT EXISTS idx_employees_manager_id ON employees(manager_id);
```

### 7. `addresses` Table

Ensure the `addresses` table exists:

```sql
CREATE TABLE IF NOT EXISTS addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT,
  name TEXT,
  street TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT,
  zip_code TEXT,
  latitude NUMERIC(10, 8),
  longitude NUMERIC(11, 8),
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON addresses(user_id);
```

### 8. `payments` Table

Ensure the `payments` table exists:

```sql
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id),
  amount NUMERIC(10, 2) NOT NULL,
  method TEXT NOT NULL, -- 'CARD', 'MOBILE'
  status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'COMPLETED', 'FAILED'
  gateway_id TEXT,
  gateway_response JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
```

## 🔐 RLS (Row Level Security) Policies

Make sure to set up appropriate RLS policies for these tables:

### Service Catalog
```sql
-- Allow all authenticated users to read active services
CREATE POLICY "Allow read active services" ON service_catalog
  FOR SELECT USING (is_active = true);

-- Allow only admins to manage services
CREATE POLICY "Allow admin manage services" ON service_catalog
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM users 
      WHERE users.id = auth.uid() 
      AND users.role = 'ADMIN'
    )
  );
```

### Product Catalog
```sql
-- Allow all authenticated users to read active products
CREATE POLICY "Allow read active products" ON product_catalog
  FOR SELECT USING (is_active = true);

-- Allow only admins to manage products
CREATE POLICY "Allow admin manage products" ON product_catalog
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM users 
      WHERE users.id = auth.uid() 
      AND users.role = 'ADMIN'
    )
  );
```

### Bookings
```sql
-- Allow customers to read their own bookings
CREATE POLICY "Allow customers read own bookings" ON bookings
  FOR SELECT USING (customer_id = auth.uid());

-- Allow customers to create bookings
CREATE POLICY "Allow customers create bookings" ON bookings
  FOR INSERT WITH CHECK (customer_id = auth.uid());

-- Allow managers to read and update AT_HOME bookings
CREATE POLICY "Allow managers manage at-home bookings" ON bookings
  FOR ALL USING (
    booking_type = 'AT_HOME' AND
    EXISTS (
      SELECT 1 FROM users 
      WHERE users.id = auth.uid() 
      AND users.role = 'MANAGER'
    )
  );
```

### Employees
```sql
-- Allow managers to read and manage their employees
CREATE POLICY "Allow managers manage employees" ON employees
  FOR ALL USING (
    manager_id = auth.uid() AND
    EXISTS (
      SELECT 1 FROM users 
      WHERE users.id = auth.uid() 
      AND users.role = 'MANAGER'
    )
  );
```

## ✅ Verification Queries

Run these queries to verify your setup:

```sql
-- Check service_catalog table
SELECT COUNT(*) FROM service_catalog WHERE is_active = true;

-- Check product_catalog table
SELECT COUNT(*) FROM product_catalog WHERE is_active = true;

-- Check bookings with AT_HOME type
SELECT COUNT(*) FROM bookings WHERE booking_type = 'AT_HOME' AND status = 'AWAITING_MANAGER';

-- Check employees (beauticians)
SELECT COUNT(*) FROM employees WHERE role = 'BEAUTICIAN' AND status = 'ACTIVE';
```

## 📝 Notes

1. All timestamps use `TIMESTAMP WITH TIME ZONE` for proper timezone handling
2. Foreign keys use `ON DELETE CASCADE` where appropriate to maintain referential integrity
3. Indexes are created for frequently queried columns
4. RLS policies should be adjusted based on your specific security requirements
5. Make sure to enable RLS on all tables: `ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;`

