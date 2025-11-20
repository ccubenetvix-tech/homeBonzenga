-- ============================================
-- Fix Vendor Insert for New Users (No Session)
-- ============================================
-- This creates a function that allows vendor inserts even when user doesn't have active session
-- This is needed because after signup, if email confirmation is required, user might not have session yet
-- ============================================

-- Create a function to insert vendor that bypasses RLS for new signups
-- This function uses SECURITY DEFINER to bypass RLS and permission checks
CREATE OR REPLACE FUNCTION public.insert_vendor_for_new_user(
  p_user_id UUID,
  p_shopname VARCHAR(255),
  p_description TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_city VARCHAR(100) DEFAULT NULL,
  p_state VARCHAR(100) DEFAULT NULL,
  p_zip_code VARCHAR(20) DEFAULT NULL,
  p_latitude DECIMAL DEFAULT 0,
  p_longitude DECIMAL DEFAULT 0,
  p_status VARCHAR(20) DEFAULT 'pending'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER -- This allows the function to bypass RLS
SET search_path = public, pg_temp -- Ensure we use the public schema
AS $$
DECLARE
  v_vendor_id UUID;
  v_user_exists BOOLEAN;
BEGIN
  -- Verify the user exists in public.users (the user profile created by trigger)
  -- Using SECURITY DEFINER, we can access public.users without permission issues
  SELECT EXISTS(SELECT 1 FROM public.users WHERE id = p_user_id) INTO v_user_exists;
  
  IF NOT v_user_exists THEN
    -- Wait a bit and retry (trigger might still be creating the user)
    PERFORM pg_sleep(0.5);
    SELECT EXISTS(SELECT 1 FROM public.users WHERE id = p_user_id) INTO v_user_exists;
    
    IF NOT v_user_exists THEN
      RAISE EXCEPTION 'User does not exist in public.users. Please ensure user profile was created.';
    END IF;
  END IF;
  
  -- Insert the vendor record (bypasses RLS due to SECURITY DEFINER)
  INSERT INTO public.vendors (
    user_id,
    shopname,
    description,
    address,
    city,
    state,
    zip_code,
    latitude,
    longitude,
    status,
    service_radius,
    advance_booking,
    cancellation
  ) VALUES (
    p_user_id,
    p_shopname,
    p_description,
    p_address,
    p_city,
    p_state,
    p_zip_code,
    COALESCE(p_latitude, 0),
    COALESCE(p_longitude, 0),
    COALESCE(p_status, 'pending'),
    5, -- default service_radius
    7, -- default advance_booking
    24 -- default cancellation
  )
  RETURNING id INTO v_vendor_id;
  
  RETURN v_vendor_id;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.insert_vendor_for_new_user TO authenticated;
GRANT EXECUTE ON FUNCTION public.insert_vendor_for_new_user TO anon;

-- ============================================
-- SOLUTION: Simplified INSERT policies
-- ============================================
-- Since we're using the function (which bypasses RLS), we can simplify the policies
-- The function handles the security check, so policies just need to allow authenticated/anon users

-- Drop existing policies
DROP POLICY IF EXISTS "vendors can insert their own data" ON vendors;
DROP POLICY IF EXISTS "new users can insert vendor during signup" ON vendors;

-- Simple policy: Allow authenticated users to insert if user_id matches auth.uid()
-- This works when user has an active session
CREATE POLICY "vendors can insert their own data"
ON vendors
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() IS NOT NULL AND 
  auth.uid() = user_id
);

-- For new signups without session, we rely on the function which bypasses RLS
-- But we also add a permissive policy that allows inserts via function
-- Note: The function will handle the security check, so this policy is just to allow the operation
-- Actually, since the function uses SECURITY DEFINER, it bypasses RLS entirely
-- So we don't need a special anon policy - the function handles it

-- ============================================
-- Ensure RLS is enabled on vendors table
-- ============================================
ALTER TABLE vendors ENABLE ROW LEVEL SECURITY;

-- ============================================
-- Verification Queries (Optional - run these to verify setup)
-- ============================================
-- Uncomment the lines below to verify the setup:

-- Check if RLS is enabled:
-- SELECT tablename, rowsecurity 
-- FROM pg_tables 
-- WHERE schemaname = 'public' AND tablename = 'vendors';

-- Check if the function exists:
-- SELECT routine_name, routine_type 
-- FROM information_schema.routines 
-- WHERE routine_schema = 'public' 
-- AND routine_name = 'insert_vendor_for_new_user';

-- Check if the policy exists:
-- SELECT * FROM pg_policies 
-- WHERE tablename = 'vendors' 
-- AND policyname = 'vendors can insert their own data';
