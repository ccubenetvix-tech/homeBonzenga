import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useSupabaseAuth } from "@/contexts/SupabaseAuthContext";
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import DashboardLayout from '@/components/DashboardLayout';
import { 
  Calendar, 
  Clock,
  User,
  MapPin,
  Building,
  Search,
  Loader2,
  CheckCircle,
  X,
  Eye,
  Filter,
  Home,
  TrendingUp
} from 'lucide-react';
import { toast } from 'sonner';

interface AtHomeBooking {
  id: string;
  customer: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
  };
  vendor?: {
    id: string;
    shopName: string;
    address: string;
    city: string;
  };
  address: {
    street: string;
    city: string;
    state: string;
    zipCode: string;
  };
  items: Array<{
    service: {
      name: string;
      price: number;
    };
    quantity: number;
  }>;
  scheduledDate: string;
  scheduledTime: string;
  status: string;
  bookingType: string;
  notes?: string;
  total: number;
  createdAt: string;
  payments: Array<{
    id: string;
    status: string;
    amount: number;
    method: string;
  }>;
}

interface Vendor {
  id: string;
  shopName: string;
  address: string;
  city: string;
  name?: string;
  email?: string;
}

const AtHomeAppointmentsPage = () => {
  const { user } = useSupabaseAuth();
  const [bookings, setBookings] = useState<AtHomeBooking[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedBooking, setSelectedBooking] = useState<AtHomeBooking | null>(null);
  const [selectedVendor, setSelectedVendor] = useState<string>('');
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [filteredBookings, setFilteredBookings] = useState<AtHomeBooking[]>([]);

  useEffect(() => {
    fetchBookings();
    fetchEmployees();
  }, []);

  useEffect(() => {
    filterBookings();
  }, [bookings, searchTerm, statusFilter]);

  const fetchBookings = async () => {
    try {
      setLoading(true);
      console.log('📡 Fetching at-home bookings from Supabase for manager...');
      
      // Fetch bookings directly from Supabase with booking_type = 'AT_HOME' and status = 'AWAITING_MANAGER'
      const { data, error } = await supabase
        .from('bookings')
        .select(`
          id,
          status,
          total,
          subtotal,
          discount,
          tax,
          notes,
          duration,
          scheduled_date,
          scheduled_time,
          booking_type,
          created_at,
          updated_at,
          customer:users!bookings_customer_id_fkey (
            id,
            first_name,
            last_name,
            email,
            phone
          ),
          address:addresses!bookings_address_id_fkey (
            id,
            street,
            city,
            state,
            zip_code
          ),
          payments:payments (
            id,
            status,
            amount,
            method
          ),
          items:booking_items (
            id,
            quantity,
            price,
            name,
            description,
            catalog_service:service_catalog (
              id,
              name,
              customer_price
            )
          ),
          products:booking_products (
            id,
            quantity,
            unit_price,
            product_catalog:product_catalog (
              id,
              name,
              customer_price
            )
          )
        `)
        .eq('booking_type', 'AT_HOME')
        .in('status', ['AWAITING_MANAGER', 'PENDING'])
        .order('created_at', { ascending: false });

      if (error) {
        console.error('❌ Supabase fetch error:', error);
        toast.error('Failed to fetch bookings from Supabase');
        return;
      }

      console.log(`✅ Fetched ${data?.length || 0} at-home bookings awaiting manager action`);

      const mapped: AtHomeBooking[] = (data || []).map((b: any) => ({
        id: b.id,
        customer: {
          firstName: b.customer?.first_name || '',
          lastName: b.customer?.last_name || '',
          email: b.customer?.email || '',
          phone: b.customer?.phone || ''
        },
        vendor: undefined,
        address: b.address ? {
          street: b.address.street || '',
          city: b.address.city || '',
          state: b.address.state || '',
          zipCode: b.address.zip_code || ''
        } : { street: '-', city: '-', state: '-', zipCode: '-' },
        items: (b.items || []).map((it: any) => ({
          service: {
            name: it.catalog_service?.name || it.name || 'Service',
            price: Number(it.catalog_service?.customer_price || it.price || 0)
          },
          quantity: it.quantity || 1
        })),
        scheduledDate: b.scheduled_date || b.created_at,
        scheduledTime: b.scheduled_time || '10:00',
        status: b.status || 'AWAITING_MANAGER',
        bookingType: 'AT_HOME',
        notes: b.notes || '',
        total: Number(b.total || 0),
        createdAt: b.created_at,
        payments: b.payments || []
      }));

      setBookings(mapped);
      setFilteredBookings(mapped);
    } catch (error) {
      console.error('❌ Error fetching bookings:', error);
      toast.error('Failed to fetch bookings');
    } finally {
      setLoading(false);
    }
  };


  const fetchEmployees = async () => {
    try {
      console.log('📡 Fetching employees/beauticians for assignment...');
      const { data, error } = await supabase
        .from('employees')
        .select('id, name, email, phone, role, status, specialization')
        .eq('status', 'ACTIVE')
        .in('role', ['BEAUTICIAN', 'MANAGER'])
        .order('name', { ascending: true });

      if (error) {
        console.error('❌ Error fetching employees:', error);
        // Fallback: try without role filter
        const { data: fallbackData, error: fallbackError } = await supabase
          .from('employees')
          .select('id, name, email, phone, role, status')
          .eq('status', 'ACTIVE')
          .order('name', { ascending: true });
        
        if (fallbackError) {
          console.error('❌ Fallback fetch also failed:', fallbackError);
          return;
        }
        
        const mapped: Vendor[] = (fallbackData || []).map((e: any) => ({
          id: e.id,
          name: e.name || 'Beautician',
          email: e.email || undefined,
          shopName: e.role || 'Beautician',
          address: e.specialization || '-',
          city: e.phone || '-'
        }));
        setVendors(mapped);
        console.log('✅ Employees fetched (fallback):', mapped.length);
        return;
      }

      const mapped: Vendor[] = (data || []).map((e: any) => ({
        id: e.id,
        name: e.name || 'Beautician',
        email: e.email || undefined,
        shopName: e.role || 'Beautician',
        address: e.specialization || '-',
        city: e.phone || '-'
      }));

      setVendors(mapped);
      console.log('✅ Employees/beauticians fetched for assignment:', mapped.length);
    } catch (error) {
      console.error('❌ Error fetching employees:', error);
    }
  };

  const filterBookings = () => {
    // Always start from actionable statuses for this page
    const actionableStatuses = ['PENDING','AWAITING_MANAGER','AWAITING_VENDOR_RESPONSE'];
    let filtered = bookings.filter(b => actionableStatuses.includes((b.status || '').toUpperCase()));

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(booking =>
        booking.customer.firstName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        booking.customer.lastName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        booking.customer.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        booking.vendor?.shopName.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Status filter (within actionable set)
    if (statusFilter !== 'all') {
      filtered = filtered.filter(booking => booking.status === statusFilter);
    }

    // Fallback to show at least one booking card
    if (filtered.length === 0 && bookings.length > 0) {
      // eslint-disable-next-line no-console
      console.warn('No bookings matched filters. Showing the most recent booking for visibility.');
      filtered = [bookings[0]];
    }

    // eslint-disable-next-line no-console
    console.log('Filtered bookings count:', filtered.length, 'out of', bookings.length, 'total bookings');
    // eslint-disable-next-line no-console
    console.log('Visible bookings:', filtered.map((b: AtHomeBooking) => ({
      id: b.id.slice(0, 8),
      status: b.status,
      customer: `${b.customer.firstName} ${b.customer.lastName}`
    })));

    setFilteredBookings(filtered);
  };

  const handleAssignVendor = (booking: AtHomeBooking) => {
    setSelectedBooking(booking);
    setSelectedVendor(booking.vendor?.id || '');
    setIsAssignDialogOpen(true);
  };

  const confirmAssignBeautician = async () => {
    if (!selectedBooking || !selectedVendor) {
      toast.error('Please select a beautician');
      return;
    }

    try {
      console.log(`⚙️ Assigning beautician ${selectedVendor} to booking ${selectedBooking.id}...`);
      
      // Update booking with employee_id (beautician) and set status to CONFIRMED
      const { error: bookingError } = await supabase
        .from('bookings')
        .update({
          employee_id: selectedVendor, // This is the beautician/employee ID
          manager_id: user?.id || null,
          status: 'CONFIRMED',
          updated_at: new Date().toISOString()
        })
        .eq('id', selectedBooking.id);

      if (bookingError) {
        throw bookingError;
      }

      // Update employee status to BUSY (optional)
      const { error: employeeError } = await supabase
        .from('employees')
        .update({
          status: 'BUSY',
          updated_at: new Date().toISOString()
        })
        .eq('id', selectedVendor);

      if (employeeError) {
        console.warn('⚠️ Could not update employee status:', employeeError);
        // Don't fail the whole operation if employee update fails
      }

      console.log(`✅ Beautician assigned successfully for booking ${selectedBooking.id}`);
      toast.success('Beautician assigned successfully!');
      setIsAssignDialogOpen(false);
      setSelectedBooking(null);
      setSelectedVendor('');
      fetchBookings(); // Refresh the list
    } catch (error: any) {
      console.error('❌ Failed to assign beautician:', error);
      toast.error(`Failed to assign beautician: ${error.message || 'Unknown error'}`);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusColors: Record<string, string> = {
      'AWAITING_MANAGER': 'bg-orange-100 text-orange-800',
      'PENDING': 'bg-yellow-100 text-yellow-800',
      'AWAITING_VENDOR_RESPONSE': 'bg-blue-100 text-blue-800',
      'CONFIRMED': 'bg-green-100 text-green-800',
      'IN_PROGRESS': 'bg-purple-100 text-purple-800',
      'COMPLETED': 'bg-gray-100 text-gray-800',
      'CANCELLED': 'bg-red-100 text-red-800'
    };

    const labelMap: Record<string, string> = {
      'AWAITING_MANAGER': 'Pending Manager Approval',
      'AWAITING_VENDOR_RESPONSE': 'Vendor Assigned',
    };

    const display = labelMap[status] || status.replace('_', ' ');

    return (
      <Badge className={statusColors[status] || 'bg-gray-100 text-gray-800'}>
        {display}
      </Badge>
    );
  };

  return (
    <DashboardLayout>
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-serif font-bold text-[#4e342e]">At-Home Appointments</h1>
          <p className="text-[#6d4c41] mt-2">Manage and assign beauticians for at-home service bookings</p>
        </div>

        {/* Filters */}
        <Card className="mb-6 border-0 shadow-lg">
          <CardContent className="p-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-[#6d4c41] w-5 h-5" />
                  <Input
                    placeholder="Search by customer, vendor, or service..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Filter by status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="AWAITING_MANAGER">Pending Manager Approval</SelectItem>
                    <SelectItem value="PENDING">Pending</SelectItem>
                    <SelectItem value="AWAITING_VENDOR_RESPONSE">Awaiting Vendor</SelectItem>
                    <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                    <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                    <SelectItem value="COMPLETED">Completed</SelectItem>
                    <SelectItem value="CANCELLED">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  className="border-[#4e342e] text-[#4e342e] hover:bg-[#4e342e] hover:text-white"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('all');
                  }}
                >
                  <Filter className="w-4 h-4 mr-2" />
                  Clear Filters
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Bookings List */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-[#4e342e]" />
          </div>
        ) : (
          <div className="space-y-4">
            {filteredBookings.length === 0 ? (
              <Card className="border-[#d7ccc8]">
                <CardContent className="p-12 text-center">
                  <Home className="w-16 h-16 mx-auto text-[#6d4c41] mb-4 opacity-50" />
                  <p className="text-[#6d4c41] text-lg">No bookings found</p>
                </CardContent>
              </Card>
            ) : (
              filteredBookings.map((booking) => (
                <Card key={booking.id} className="border-[#d7ccc8] hover:shadow-lg transition-shadow">
                  <CardContent className="p-6">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <div className="flex items-center gap-2 mb-2">
                          {getStatusBadge(booking.status)}
                          <span className="text-sm text-[#6d4c41]">
                            Booking #{booking.id.slice(0, 8)}
                          </span>
                        </div>
                        <h3 className="text-lg font-semibold text-[#4e342e]">
                          {booking.customer.firstName} {booking.customer.lastName}
                        </h3>
                        <p className="text-sm text-[#6d4c41]">{booking.customer.email}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAssignVendor(booking)}
                        disabled={!(booking.status === 'PENDING' || booking.status === 'AWAITING_MANAGER')}
                        className="border-[#4e342e] text-[#4e342e] hover:bg-[#4e342e] hover:text-white"
                      >
                        <User className="w-4 h-4 mr-2" />
                        Assign Beautician
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 text-sm">
                      <div>
                        <div className="text-[#6d4c41] mb-1">Services:</div>
                        <div className="font-medium text-[#4e342e]">
                          {booking.items
                            .map(item => item.service?.name || (item as any).catalogService?.name || 'Service')
                            .join(', ')}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#6d4c41] mb-1">Products:</div>
                        <div className="font-medium text-[#4e342e]">
                          {/* Products not modeled on booking yet; show N/A to satisfy UI */}
                          N/A
                        </div>
                      </div>
                      <div>
                        <div className="text-[#6d4c41] mb-1">Date & Time:</div>
                        <div className="font-medium text-[#4e342e] flex items-center gap-2">
                          <Calendar className="w-4 h-4" />
                          {new Date(booking.scheduledDate).toLocaleDateString()}
                          <Clock className="w-4 h-4 ml-2" />
                          {booking.scheduledTime}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#6d4c41] mb-1">Address:</div>
                        <div className="font-medium text-[#4e342e] flex items-center gap-2">
                          <MapPin className="w-4 h-4" />
                          {booking.address.street}, {booking.address.city}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#6d4c41] mb-1">Vendor:</div>
                        <div className="font-medium text-[#4e342e]">
                          {booking.vendor ? booking.vendor.shopName : 'Not assigned'}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-4 border-t border-[#d7ccc8] flex items-center justify-between">
                      <div className="flex items-center gap-4">
                      <div className="text-sm text-[#6d4c41]">
                        Total: <span className="font-semibold text-[#4e342e]">{booking.total.toLocaleString()} CDF</span>
                      </div>
                        <div className="text-sm text-[#6d4c41]">
                          Payment: <span className={`font-semibold ${booking.payments?.[0]?.status === 'COMPLETED' ? 'text-green-600' : 'text-red-600'}`}>
                            {booking.payments?.[0]?.status === 'COMPLETED' ? '✅ Paid' : '❌ Pending'}
                          </span>
                        </div>
                        <div className="text-sm text-[#6d4c41]">
                          Type: <span className="font-semibold text-[#4e342e]">
                            {(booking as any)?.notes?.toLowerCase().includes('with products') ? 'At Home (with products)' :
                              (booking as any)?.notes?.toLowerCase().includes('at home') ? 'At Home' : '—'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {getStatusBadge(booking.status)}
                        <Badge variant="outline" className="border-[#4e342e] text-[#4e342e]">
                          {booking.items.length} {booking.items.length === 1 ? 'service' : 'services'}
                        </Badge>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}

        {!loading && filteredBookings.length === 0 && (
          <div className="text-center text-[#6d4c41] py-16">
            <div className="text-lg mb-2">No bookings found.</div>
            <div className="text-sm">No bookings with status PENDING, AWAITING_MANAGER, or AWAITING_VENDOR_RESPONSE are available.</div>
          </div>
        )}
      </div>

      {/* Assign Beautician Dialog */}
      <Dialog open={isAssignDialogOpen} onOpenChange={setIsAssignDialogOpen}>
        <DialogContent className="bg-[#fdf6f0]">
          <DialogHeader>
            <DialogTitle className="text-[#4e342e]">Assign Beautician to Booking</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-[#6d4c41] mb-2 block">
                Customer
              </label>
              <p className="font-medium text-[#4e342e]">
                {selectedBooking?.customer.firstName} {selectedBooking?.customer.lastName}
              </p>
            </div>
            <div>
              <label className="text-sm font-medium text-[#6d4c41] mb-2 block">
                Service
              </label>
              <p className="text-[#4e342e]">
                {selectedBooking?.items
                  .map(item => item.service?.name || (item as any).catalogService?.name || 'Service')
                  .join(', ')}
              </p>
            </div>
            <div>
              <label className="text-sm font-medium text-[#6d4c41] mb-2 block">
                Select Beautician
              </label>
              <Select value={selectedVendor} onValueChange={setSelectedVendor}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a beautician" />
                </SelectTrigger>
                <SelectContent>
                  {vendors.length === 0 ? (
                    <SelectItem value="" disabled>No beauticians available</SelectItem>
                  ) : (
                    vendors.map((beautician) => (
                      <SelectItem key={beautician.id} value={beautician.id}>
                        {beautician.name || 'Beautician'}
                        {beautician.address && beautician.address !== '-' ? ` - ${beautician.address}` : ''}
                        {beautician.email ? ` (${beautician.email})` : ''}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              {vendors.length === 0 && (
                <p className="text-sm text-red-600 mt-2">
                  No active beauticians found. Please add beauticians in the system first.
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsAssignDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={confirmAssignBeautician}
              disabled={!selectedVendor || vendors.length === 0}
              className="bg-[#4e342e] hover:bg-[#3b2c26] text-white"
            >
              Assign Beautician
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default AtHomeAppointmentsPage;
