# At-Home Services Schema Migration

## 📋 How to Run This Migration

1. **Open Supabase Dashboard**
   - Go to your Supabase project
   - Navigate to **SQL Editor**

2. **Run the Migration**
   - Open the file: `Create_At_Home_Services_Schema.sql`
   - Copy the entire contents
   - Paste into Supabase SQL Editor
   - Click **Run** or press `Ctrl+Enter` (Windows) / `Cmd+Enter` (Mac)

3. **Verify the Migration**
   - Check for any errors in the SQL Editor output
   - Run the verification queries at the end of the script (uncomment them)
   - Verify tables exist in the **Table Editor**

## 📊 What This Migration Creates

### New Tables
- ✅ `service_catalog` - Stores at-home services
- ✅ `product_catalog` - Stores products for at-home services
- ✅ `booking_products` - Junction table for booking products
- ✅ `employees` - Stores beauticians (if not exists)
- ✅ `addresses` - Stores customer addresses (if not exists)
- ✅ `payments` - Stores payment records (if not exists)

### Modified Tables
- ✅ `bookings` - Adds `booking_type`, `employee_id`, `manager_id` columns
- ✅ `booking_items` - Adds `catalog_service_id` column

### Indexes Created
- Performance indexes on frequently queried columns
- Foreign key indexes for relationships

### RLS Policies
- Service catalog: Read active services (all users), Manage (admins only)
- Product catalog: Read active products (all users), Manage (admins only)
- Bookings: Customers can read/create their own, Managers can manage AT_HOME bookings
- Employees: Managers can manage their own employees
- Addresses: Users can manage their own addresses
- Payments: Users can manage their own payments
- Booking items/products: Users can manage items for their bookings

## ⚠️ Important Notes

1. **Backup First**: Always backup your database before running migrations
2. **Test Environment**: Test in a development/staging environment first
3. **RLS Policies**: The policies assume your `users` table has a `role` column
4. **Auth Integration**: Policies use `auth.uid()` which requires Supabase Auth to be set up
5. **Foreign Keys**: Make sure referenced tables (`users`, `bookings`) exist before running

## 🔍 Troubleshooting

### Error: "relation does not exist"
- Make sure the referenced table exists first
- Check table names match your existing schema

### Error: "column already exists"
- The migration uses `IF NOT EXISTS` and `DO $$` blocks to handle existing columns
- This is safe to run multiple times

### RLS Policy Errors
- Check that your `users` table has a `role` column
- Verify Supabase Auth is properly configured
- Check that RLS is enabled on the tables

### Foreign Key Errors
- Ensure referenced tables exist
- Check that foreign key columns have matching data types

## ✅ Post-Migration Checklist

- [ ] All tables created successfully
- [ ] All columns added to existing tables
- [ ] All indexes created
- [ ] RLS enabled on all tables
- [ ] RLS policies created and working
- [ ] Triggers created for updated_at
- [ ] Test admin can create services/products
- [ ] Test customer can view active services/products
- [ ] Test booking creation works
- [ ] Test manager can see and assign beauticians

## 📞 Support

If you encounter issues:
1. Check the SQL Editor error messages
2. Verify your Supabase project settings
3. Check that all referenced tables exist
4. Verify RLS policies match your user roles

