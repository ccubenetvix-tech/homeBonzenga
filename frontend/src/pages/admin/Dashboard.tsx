import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Link } from 'react-router-dom';
import DashboardLayout from '@/components/DashboardLayout';
import { 
  Users, 
  Building, 
  Calendar, 
  DollarSign, 
  TrendingUp,
  Eye,
  Settings,
  BarChart3,
  UserPlus,
  Package,
  CreditCard,
  Activity,
  Loader2,
  UserCheck,
  AlertCircle,
  CheckCircle,
  Clock,
  Star,
  Target,
  Shield,
  TrendingDown,
  RefreshCw,
  Sparkles,
  X,
  AlertTriangle,
  UserX,
  Phone,
  Mail,
  Scissors,
  Home
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

interface AdminStats {
  totalUsers: number;
  totalVendors: number;
  totalManagers: number;
  pendingApprovals: number;
  totalRevenue: number;
  monthlyRevenue: number;
  pendingPayouts: number;
  refundRequests: number;
  activeUsers: number;
  suspendedUsers: number;
  activeVendors: number;
  pendingVendors: number;
  totalBookings: number;
  completedBookings: number;
  atHomeBookings: number;
  salonBookings: number;
  totalCommissions: number;
  pendingDisputes: number;
  averageRating: number;
  totalCatalogServices: number;
  activeCatalogServices: number;
  totalCatalogProducts: number;
  activeCatalogProducts: number;
}

interface RecentActivity {
  id: string;
  type: 'user_registration' | 'vendor_approval' | 'booking_completed' | 'payment_processed' | 'dispute_created' | 'refund_processed' | 'manager_approval' | 'beautician_approval' | 'vendor_suspension' | 'user_suspension' | 'payment_failed' | 'booking_cancelled';
  description: string;
  timestamp: string;
  user?: {
    name: string;
    email: string;
    phone?: string;
  };
  vendor?: {
    name: string;
    businessName: string;
    email: string;
  };
  amount?: number;
  status?: 'success' | 'pending' | 'failed' | 'cancelled';
  bookingType?: string;
}


interface TopVendor {
  id: string;
  shopname: string;
  businessType: string;
  totalRevenue: number;
  totalBookings: number;
  averageRating: number;
  status: string;
}

interface PendingVendor {
  id: string;
  shopname: string;
  status: string;
  created_at: string;
  user: {
    email: string;
    first_name: string;
    last_name: string;
  };
}

const AdminDashboard = () => {
  const { user } = useSupabaseAuth();
  const { t } = useTranslation();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recentActivity, setRecentActivity] = useState<RecentActivity[]>([]);
  const [topVendors, setTopVendors] = useState<TopVendor[]>([]);
  const [pendingVendors, setPendingVendors] = useState<PendingVendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingVendor, setProcessingVendor] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminData();
  }, []);

  const fetchAdminData = async () => {
    const errors: string[] = []; // Declare outside try block for access in catch
    try {
      setLoading(true);
      console.log('📊 Fetching admin dashboard data from Supabase...');
      
      // First, check if Supabase is properly configured
      const { data: testData, error: testError } = await supabase.from('users').select('count').limit(1);
      if (testError) {
        console.error('❌ Supabase connection test failed:', testError);
        if (testError.code === 'PGRST116' || testError.message?.includes('relation') || testError.message?.includes('does not exist')) {
          toast.error('Database tables not found. Please check if migrations have been applied.');
        } else if (testError.code === '42501' || testError.message?.includes('permission denied') || testError.message?.includes('RLS')) {
          toast.error('Access denied. Please check Row Level Security (RLS) policies in Supabase.');
        } else {
          toast.error(`Database error: ${testError.message || 'Unknown error'}`);
        }
        setLoading(false);
        return;
      }
      
      console.log('✅ Supabase connection successful');
      
      // Fetch all data in parallel from Supabase
      // Note: Using snake_case column names as Supabase uses that convention
      const [
        usersResult,
        vendorsResult,
        employeesResult,
        bookingsResult,
        paymentsResult,
        reviewsResult,
        servicesCatalogResult,
        productsCatalogResult
      ] = await Promise.all([
        supabase.from('users').select('id, role, status', { count: 'exact' }),
        supabase.from('vendors').select('id, status, shopname', { count: 'exact' }),
        supabase.from('employees').select('id, role, status', { count: 'exact' }),
        supabase.from('bookings').select('id, status, total, booking_type, created_at', { count: 'exact' }),
        supabase.from('payments').select('id, amount, status, refund_amount, created_at', { count: 'exact' }),
        supabase.from('reviews').select('id, rating', { count: 'exact' }),
        supabase.from('service_catalog').select('id, is_active', { count: 'exact' }),
        supabase.from('product_catalog').select('id, is_active', { count: 'exact' })
      ]);

      // Log errors for debugging and show user-friendly messages
      if (usersResult.error) {
        console.error('❌ Users fetch error:', usersResult.error);
        errors.push(`Users: ${usersResult.error.message || 'Failed to fetch'}`);
      } else {
        console.log(`✅ Users: ${usersResult.count || usersResult.data?.length || 0} found`);
      }
      
      if (vendorsResult.error) {
        console.error('❌ Vendors fetch error:', vendorsResult.error);
        errors.push(`Vendors: ${vendorsResult.error.message || 'Failed to fetch'}`);
      } else {
        console.log(`✅ Vendors: ${vendorsResult.count || vendorsResult.data?.length || 0} found`);
      }
      
      if (employeesResult.error) {
        console.error('❌ Employees fetch error:', employeesResult.error);
        errors.push(`Employees: ${employeesResult.error.message || 'Failed to fetch'}`);
      } else {
        console.log(`✅ Employees: ${employeesResult.count || employeesResult.data?.length || 0} found`);
      }
      
      if (bookingsResult.error) {
        console.error('❌ Bookings fetch error:', bookingsResult.error);
        errors.push(`Bookings: ${bookingsResult.error.message || 'Failed to fetch'}`);
      } else {
        console.log(`✅ Bookings: ${bookingsResult.count || bookingsResult.data?.length || 0} found`);
      }
      
      if (paymentsResult.error) {
        console.error('❌ Payments fetch error:', paymentsResult.error);
        errors.push(`Payments: ${paymentsResult.error.message || 'Failed to fetch'}`);
      } else {
        console.log(`✅ Payments: ${paymentsResult.count || paymentsResult.data?.length || 0} found`);
      }
      
      if (reviewsResult.error) {
        console.error('❌ Reviews fetch error:', reviewsResult.error);
        errors.push(`Reviews: ${reviewsResult.error.message || 'Failed to fetch'}`);
      } else {
        console.log(`✅ Reviews: ${reviewsResult.count || reviewsResult.data?.length || 0} found`);
      }
      
      if (servicesCatalogResult.error) {
        console.error('❌ Service Catalog fetch error:', servicesCatalogResult.error);
        errors.push(`Service Catalog: ${servicesCatalogResult.error.message || 'Failed to fetch'}`);
      } else {
        console.log(`✅ Service Catalog: ${servicesCatalogResult.count || servicesCatalogResult.data?.length || 0} found`);
      }
      
      if (productsCatalogResult.error) {
        console.error('❌ Product Catalog fetch error:', productsCatalogResult.error);
        errors.push(`Product Catalog: ${productsCatalogResult.error.message || 'Failed to fetch'}`);
      } else {
        console.log(`✅ Product Catalog: ${productsCatalogResult.count || productsCatalogResult.data?.length || 0} found`);
      }

      // Show errors if any
      if (errors.length > 0) {
        console.warn('⚠️ Some data failed to load:', errors);
        toast.warning(`Some data failed to load. Check console for details. (${errors.length} errors)`);
      }

      // Process users (handle errors gracefully)
      const users = usersResult.data || [];
      const totalUsers = usersResult.count ?? users.length;
      const activeUsers = users.filter(u => u?.status === 'ACTIVE').length;
      const suspendedUsers = users.filter(u => u?.status === 'SUSPENDED').length;
      
      console.log(`📊 Processed Users: Total=${totalUsers}, Active=${activeUsers}, Suspended=${suspendedUsers}`);
      
      // Process employees (managers and beauticians)
      const employees = employeesResult.data || [];
      const employeeManagers = employees.filter(e => e?.role === 'MANAGER').length;
      const userManagers = users.filter(u => u?.role === 'MANAGER').length;
      const totalManagers = employeeManagers + userManagers;
      console.log(`📊 Processed Managers: Employees=${employeeManagers}, Users=${userManagers}, Total=${totalManagers}`);

      // Process vendors
      const vendors = vendorsResult.data || [];
      const totalVendors = vendorsResult.count ?? vendors.length;
      const activeVendors = vendors.filter(v => v?.status === 'APPROVED').length;
      const pendingVendors = vendors.filter(v => v?.status === 'PENDING').length;
      const pendingApprovals = pendingVendors;
      console.log(`📊 Processed Vendors: Total=${totalVendors}, Active=${activeVendors}, Pending=${pendingVendors}`);

      // Process bookings
      const bookings = bookingsResult.data || [];
      const totalBookings = bookingsResult.count ?? bookings.length;
      const completedBookings = bookings.filter(b => b?.status === 'COMPLETED').length;
      // Count by booking_type if column exists
      const atHomeBookings = bookings.filter(b => {
        if (!b) return false;
        return b.booking_type === 'AT_HOME' || (!b.booking_type && b.status); // Fallback if booking_type doesn't exist
      }).length;
      const salonBookings = bookings.filter(b => b?.booking_type === 'SALON_VISIT').length;
      console.log(`📊 Processed Bookings: Total=${totalBookings}, Completed=${completedBookings}, At-Home=${atHomeBookings}, Salon=${salonBookings}`);

      // Process payments for revenue
      const payments = paymentsResult.data || [];
      const completedPayments = payments.filter(p => p?.status === 'COMPLETED');
      const totalRevenue = completedPayments.reduce((sum, p) => {
        const amount = Number(p?.amount) || 0;
        return sum + amount;
      }, 0);
      
      // Monthly revenue (last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const monthlyPayments = completedPayments.filter(p => {
        if (p?.created_at) {
          try {
            const paymentDate = new Date(p.created_at);
            return paymentDate >= thirtyDaysAgo;
          } catch {
            return false;
          }
        }
        return false;
      });
      const monthlyRevenue = monthlyPayments.reduce((sum, p) => {
        const amount = Number(p?.amount) || 0;
        return sum + amount;
      }, 0);

      // Pending payouts (payments with status PENDING)
      const pendingPayouts = payments.filter(p => p?.status === 'PENDING')
        .reduce((sum, p) => {
          const amount = Number(p?.amount) || 0;
          return sum + amount;
        }, 0);

      // Refund requests (payments with refund_amount)
      const refundRequests = payments.filter(p => p?.refund_amount && Number(p.refund_amount) > 0).length;
      console.log(`📊 Processed Payments: Total Revenue=${totalRevenue}, Monthly=${monthlyRevenue}, Pending Payouts=${pendingPayouts}, Refunds=${refundRequests}`);

      // Average rating
      const reviews = reviewsResult.data || [];
      const averageRating = reviews.length > 0
        ? reviews.reduce((sum, r) => sum + (Number(r?.rating) || 0), 0) / reviews.length
        : 0;
      console.log(`📊 Processed Reviews: Total=${reviews.length}, Average Rating=${averageRating.toFixed(2)}`);

      // Process catalog stats
      const servicesCatalog = servicesCatalogResult.data || [];
      const totalCatalogServices = servicesCatalogResult.count ?? servicesCatalog.length;
      const activeCatalogServices = servicesCatalog.filter(s => s?.is_active === true).length;
      console.log(`📊 Processed Service Catalog: Total=${totalCatalogServices}, Active=${activeCatalogServices}`);

      const productsCatalog = productsCatalogResult.data || [];
      const totalCatalogProducts = productsCatalogResult.count ?? productsCatalog.length;
      const activeCatalogProducts = productsCatalog.filter(p => p?.is_active === true).length;
      console.log(`📊 Processed Product Catalog: Total=${totalCatalogProducts}, Active=${activeCatalogProducts}`);

      // Set stats
      setStats({
        totalUsers,
        totalVendors,
        totalManagers,
        pendingApprovals,
        totalRevenue,
        monthlyRevenue,
        pendingPayouts,
        refundRequests,
        activeUsers,
        suspendedUsers,
        activeVendors,
        pendingVendors,
        totalBookings,
        completedBookings,
        atHomeBookings,
        salonBookings,
        totalCommissions: 0, // Calculate from platform revenue if available
        pendingDisputes: 0, // Add if disputes table exists
        averageRating,
        totalCatalogServices,
        activeCatalogServices,
        totalCatalogProducts,
        activeCatalogProducts
      });

      // Fetch pending vendors with user details
      const pendingVendorIds = vendors.filter(v => v.status === 'PENDING').map(v => v.id);
      if (pendingVendorIds.length > 0) {
        const { data: vendorsWithUsers } = await supabase
          .from('vendors')
          .select(`
            id,
            shopname,
            status,
            created_at,
            user_id,
            users!vendors_user_id_fkey (
              first_name,
              last_name,
              email,
              phone
            )
          `)
          .in('id', pendingVendorIds)
          .limit(5);

        if (vendorsWithUsers) {
          setPendingVendors(vendorsWithUsers.map((v: any) => ({
            id: v.id,
            shopname: v.shopname || 'Unknown',
            status: v.status || 'PENDING',
            created_at: v.created_at || new Date().toISOString(),
            user: v.users ? {
              first_name: v.users.first_name || 'Unknown',
              last_name: v.users.last_name || '',
              email: v.users.email || '',
              phone: v.users.phone || ''
            } : {
              first_name: 'Unknown',
              last_name: '',
              email: '',
              phone: ''
            }
          })));
        }
      } else {
        setPendingVendors([]);
      }

      // Fetch recent activities from bookings, payments, and users
      const recentBookings = bookings
        .filter(b => b.created_at) // Only bookings with created_at
        .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 10);

      const activities: RecentActivity[] = recentBookings.map((booking: any) => ({
        id: booking.id,
        type: booking.status === 'COMPLETED' ? 'booking_completed' : 
              booking.status === 'CANCELLED' ? 'booking_cancelled' : 'payment_processed',
        description: `Booking ${(booking.status || 'PENDING').toLowerCase()}`,
        timestamp: booking.created_at || new Date().toISOString(),
        bookingType: 'AT_HOME', // Default since booking_type column might not exist
        status: booking.status === 'COMPLETED' ? 'success' : 
                booking.status === 'CANCELLED' ? 'cancelled' : 'pending'
      }));

      setRecentActivity(activities);

      console.log('✅ Admin dashboard data loaded from Supabase');
      if (errors.length === 0) {
        toast.success('Admin dashboard data loaded successfully');
      }
    } catch (error: any) {
      console.error('❌ Error loading admin dashboard data:', error);
      console.error('Error details:', {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        stack: error.stack
      });
      
      // Show user-friendly error message
      if (error.message?.includes('JWT') || error.message?.includes('token') || error.message?.includes('unauthorized')) {
        toast.error('Authentication error. Please log in again.');
      } else if (error.message?.includes('RLS') || error.message?.includes('permission denied') || error.code === '42501') {
        toast.error('Access denied. Please check Row Level Security (RLS) policies in Supabase. Admin users need proper RLS policies to access dashboard data.');
      } else if (error.message?.includes('relation') || error.message?.includes('does not exist') || error.code === 'PGRST116') {
        toast.error('Database tables not found. Please run the database migrations in Supabase SQL Editor.');
      } else if (error.message?.includes('network') || error.message?.includes('fetch')) {
        toast.error('Network error. Please check your internet connection and Supabase configuration.');
      } else {
        toast.error(`Failed to load dashboard data: ${error.message || 'Unknown error'}. Check browser console for details.`);
      }
      
      // Set empty stats to prevent crashes
      setStats({
        totalUsers: 0,
        totalVendors: 0,
        totalManagers: 0,
        pendingApprovals: 0,
        totalRevenue: 0,
        monthlyRevenue: 0,
        pendingPayouts: 0,
        refundRequests: 0,
        activeUsers: 0,
        suspendedUsers: 0,
        activeVendors: 0,
        pendingVendors: 0,
        totalBookings: 0,
        completedBookings: 0,
        atHomeBookings: 0,
        salonBookings: 0,
        totalCommissions: 0,
        pendingDisputes: 0,
        averageRating: 0,
        totalCatalogServices: 0,
        activeCatalogServices: 0,
        totalCatalogProducts: 0,
        activeCatalogProducts: 0
      });
    } finally {
      setLoading(false);
    }
  };

  // NOTE: Admin dashboard now fetches data directly from Supabase for real-time updates

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'success':
        return 'bg-green-100 text-green-800';
      case 'info':
        return 'bg-blue-100 text-blue-800';
      case 'warning':
        return 'bg-yellow-100 text-yellow-800';
      case 'error':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusIcon = (type: string) => {
    switch (type) {
      case 'user_registration':
        return <UserPlus className="w-4 h-4 text-white" />;
      case 'vendor_approval':
        return <Building className="w-4 h-4 text-white" />;
      case 'booking_completed':
        return <CheckCircle className="w-4 h-4 text-white" />;
      case 'booking_cancelled':
        return <X className="w-4 h-4 text-white" />;
      case 'payment_processed':
        return <CreditCard className="w-4 h-4 text-white" />;
      case 'payment_failed':
        return <AlertTriangle className="w-4 h-4 text-white" />;
      case 'refund_processed':
        return <RefreshCw className="w-4 h-4 text-white" />;
      case 'dispute_created':
        return <AlertCircle className="w-4 h-4 text-white" />;
      case 'manager_approval':
      case 'beautician_approval':
        return <UserCheck className="w-4 h-4 text-white" />;
      case 'vendor_suspension':
        return <Building className="w-4 h-4 text-white" />;
      case 'user_suspension':
        return <UserX className="w-4 h-4 text-white" />;
      default:
        return <Activity className="w-4 h-4 text-white" />;
    }
  };

  const getStatusBadgeColor = (status?: string) => {
    switch (status) {
      case 'success':
        return 'bg-green-100 text-green-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'failed':
        return 'bg-red-100 text-red-800';
      case 'cancelled':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-blue-100 text-blue-800';
    }
  };

  const handleVendorAction = async (vendorId: string, action: 'APPROVED' | 'REJECTED') => {
    if (processingVendor === vendorId) return;
    
    try {
      setProcessingVendor(vendorId);
      
      // Update vendor status in Supabase
      const { error } = await supabase
        .from('vendors')
        .update({ 
          status: action,
          updated_at: new Date().toISOString()
        })
        .eq('id', vendorId);

      if (error) {
        throw error;
      }

      toast.success(`Vendor ${action === 'APPROVED' ? 'approved' : 'rejected'} successfully`);
      
      // Refresh data
      await fetchAdminData();
    } catch (error: any) {
      console.error(`Error ${action === 'APPROVED' ? 'approving' : 'rejecting'} vendor:`, error);
      toast.error(`Failed to ${action === 'APPROVED' ? 'approve' : 'reject'} vendor: ${error.message || 'Unknown error'}`);
    } finally {
      setProcessingVendor(null);
    }
  };


  if (loading) {
    return (
      <DashboardLayout>
        <div className="min-h-screen bg-background flex items-center justify-center">
          <div className="text-center">
            <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-4" />
            <p className="text-muted-foreground">Loading admin dashboard...</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-serif font-bold text-[#4e342e] mb-2">Admin Dashboard</h1>
              <p className="text-[#6d4c41]">Welcome back, {user?.firstName}! Here's your platform overview.</p>
            </div>
            <div className="flex items-center space-x-4">
              <Button 
                variant="outline" 
                className="border-[#4e342e] text-[#4e342e] hover:bg-[#4e342e] hover:text-white"
                onClick={fetchAdminData}
                disabled={loading}
              >
                <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </div>
        </div>

        {/* Stats Cards */}
        {stats && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Total Users</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.totalUsers.toLocaleString()}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-[#f8d7da]/30 text-[#4e342e] text-xs">
                        {stats.activeUsers} Active
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <Users className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Total Vendors</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.totalVendors.toLocaleString()}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-[#6d4c41]/20 text-[#6d4c41] text-xs">
                        {stats.pendingVendors} Pending
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <Building className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Total Managers</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.totalManagers.toLocaleString()}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-[#f8d7da]/30 text-[#4e342e] text-xs">
                        {stats.totalManagers} Active
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <UserCheck className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Total Revenue</p>
                    <p className="text-2xl font-bold text-[#4e342e]">${stats.totalRevenue.toLocaleString()}</p>
                    <div className="flex items-center mt-2">
                      <TrendingUp className="w-4 h-4 text-[#6d4c41] mr-1" />
                      <span className="text-sm text-[#6d4c41]">${stats.monthlyRevenue} this month</span>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <DollarSign className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Additional Stats Row */}
        {stats && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Pending Approvals</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.pendingApprovals}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-[#6d4c41]/20 text-[#6d4c41] text-xs">
                        Requires Action
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <AlertCircle className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Total Bookings</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.totalBookings.toLocaleString()}</p>
                    <div className="flex items-center mt-2">
                      <CheckCircle className="w-4 h-4 text-[#6d4c41] mr-1" />
                      <span className="text-sm text-[#6d4c41]">{stats.completedBookings} completed</span>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <Calendar className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Pending Payouts</p>
                    <p className="text-2xl font-bold text-[#4e342e]">${stats.pendingPayouts.toLocaleString()}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-[#6d4c41]/20 text-[#6d4c41] text-xs">
                        Awaiting Approval
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <CreditCard className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Refund Requests</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.refundRequests}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-[#6d4c41]/20 text-[#6d4c41] text-xs">
                        Needs Review
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <RefreshCw className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Catalog Stats Row */}
        {stats && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Catalog Services</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.totalCatalogServices}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-green-500 text-white text-xs">
                        {stats.activeCatalogServices} Active
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <Scissors className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Catalog Products</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.totalCatalogProducts}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-green-500 text-white text-xs">
                        {stats.activeCatalogProducts} Active
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <Package className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">At-Home Bookings</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.atHomeBookings}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-[#f8d7da]/30 text-[#4e342e] text-xs">
                        {stats.completedBookings} Completed
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <Home className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 bg-white shadow-lg hover:shadow-xl transition-all duration-300 rounded-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#6d4c41]">Salon Bookings</p>
                    <p className="text-2xl font-bold text-[#4e342e]">{stats.salonBookings}</p>
                    <div className="flex items-center mt-2">
                      <Badge className="bg-[#f8d7da]/30 text-[#4e342e] text-xs">
                        Salon Visits
                      </Badge>
                    </div>
                  </div>
                  <div className="w-12 h-12 bg-gradient-to-br from-[#4e342e] to-[#6d4c41] rounded-lg flex items-center justify-center">
                    <Building className="w-6 h-6 text-white" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Quick Actions - Pending Vendors */}
        {pendingVendors.length > 0 && (
          <div className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-2xl font-serif font-bold text-[#4e342e]">Pending Vendor Approvals</h2>
              <Link to="/admin/vendors?status=PENDING">
                <Button variant="outline" className="border-[#4e342e] text-[#4e342e] hover:bg-[#4e342e] hover:text-white">
                  <Eye className="w-4 h-4 mr-2" />
                  View All
                </Button>
              </Link>
            </div>

            <Card className="border-0 bg-white shadow-lg">
              <CardContent className="p-0">
                <div className="divide-y divide-[#f8d7da]">
                  {pendingVendors.map((vendor) => (
                    <div key={vendor.id} className="p-4 hover:bg-[#fdf6f0] transition-colors">
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <div className="flex items-center space-x-3">
                            <div className="w-10 h-10 bg-[#4e342e] rounded-full flex items-center justify-center">
                              <Building className="w-5 h-5 text-white" />
                            </div>
                            <div>
                              <p className="text-sm font-medium text-[#4e342e]">{vendor.shopname}</p>
                              <p className="text-xs text-[#6d4c41]">
                                {vendor.user?.first_name} {vendor.user?.last_name} • {vendor.user?.email}
                              </p>
                              <p className="text-xs text-[#6d4c41]">
                                {new Date(vendor.created_at).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Button
                            size="sm"
                            onClick={() => handleVendorAction(vendor.id, 'APPROVED')}
                            disabled={processingVendor === vendor.id}
                            className="bg-green-600 hover:bg-green-700 text-white"
                          >
                            {processingVendor === vendor.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <CheckCircle className="w-4 h-4 mr-1" />
                                Approve
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleVendorAction(vendor.id, 'REJECTED')}
                            disabled={processingVendor === vendor.id}
                            className="border-red-500 text-red-500 hover:bg-red-500 hover:text-white"
                          >
                            {processingVendor === vendor.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <AlertCircle className="w-4 h-4 mr-1" />
                                Reject
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Recent Activity */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-serif font-bold text-[#4e342e]">Recent Activity</h2>
            <Link to="/admin/activities">
              <Button variant="outline" className="border-[#4e342e] text-[#4e342e] hover:bg-[#4e342e] hover:text-white">
                <Eye className="w-4 h-4 mr-2" />
                View All Activity
              </Button>
            </Link>
          </div>

          <Card className="border-0 bg-white shadow-lg">
            <CardContent className="p-0">
              <div className="divide-y divide-[#f8d7da]">
                {recentActivity.length === 0 ? (
                  <div className="p-8 text-center text-[#6d4c41]">
                    <Activity className="w-12 h-12 mx-auto mb-4 opacity-50" />
                    <p>No recent activity found</p>
                  </div>
                ) : (
                  recentActivity.map((activity) => (
                    <div key={activity.id} className="p-4 hover:bg-[#fdf6f0] transition-colors">
                      <div className="flex items-start space-x-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                          activity.status === 'success' ? 'bg-green-500' :
                          activity.status === 'pending' ? 'bg-yellow-500' :
                          activity.status === 'failed' ? 'bg-red-500' :
                          activity.status === 'cancelled' ? 'bg-gray-500' :
                          'bg-[#4e342e]'
                        }`}>
                          {getStatusIcon(activity.type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                              <p className="text-sm font-medium text-[#4e342e] mb-1">{activity.description}</p>
                              <p className="text-xs text-[#6d4c41] mb-2">
                                {new Date(activity.timestamp).toLocaleString('en-US', {
                                  year: 'numeric',
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })}
                              </p>
                              
                              {/* User Info */}
                              {activity.user && (
                                <div className="space-y-1 mb-2">
                                  <p className="text-xs text-[#4e342e] font-medium">{activity.user.name}</p>
                                  {activity.user.email && (
                                    <p className="text-xs text-[#6d4c41] flex items-center gap-1">
                                      <Mail className="w-3 h-3" />
                                      {activity.user.email}
                                    </p>
                                  )}
                                  {activity.user.phone && (
                                    <p className="text-xs text-[#6d4c41] flex items-center gap-1">
                                      <Phone className="w-3 h-3" />
                                      {activity.user.phone}
                                    </p>
                                  )}
                                </div>
                              )}
                              
                              {/* Vendor Info */}
                              {activity.vendor && (
                                <div className="space-y-1 mb-2">
                                  <p className="text-xs text-[#4e342e] font-medium">{activity.vendor.businessName}</p>
                                  <p className="text-xs text-[#6d4c41]">{activity.vendor.name}</p>
                                  {activity.vendor.email && (
                                    <p className="text-xs text-[#6d4c41] flex items-center gap-1">
                                      <Mail className="w-3 h-3" />
                                      {activity.vendor.email}
                                    </p>
                                  )}
                                </div>
                              )}
                              
                              {/* Amount */}
                              {activity.amount !== undefined && activity.amount > 0 && (
                                <p className="text-sm text-[#4e342e] font-semibold mb-1">
                                  ${activity.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </p>
                              )}
                              
                              {/* Booking Type */}
                              {activity.bookingType && (
                                <Badge variant="outline" className="text-xs mt-1">
                                  {activity.bookingType === 'AT_HOME' ? 'At-Home Service' : 'Salon Visit'}
                                </Badge>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-2 flex-shrink-0">
                              {activity.status && (
                                <Badge className={getStatusBadgeColor(activity.status)}>
                                  {activity.status.charAt(0).toUpperCase() + activity.status.slice(1)}
                                </Badge>
                              )}
                              <Badge className="bg-[#4e342e] text-white text-xs">
                                {activity.type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        

    
    
      </div>
    </DashboardLayout>
  );
};

export default AdminDashboard;
