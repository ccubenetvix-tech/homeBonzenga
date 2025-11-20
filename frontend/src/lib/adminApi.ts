/**
 * Admin API Client with error handling and retry logic
 */

const API_BASE = '/api'; // Use Vite proxy instead of hardcoded URL
const FALLBACK_BASE = 'http://localhost:3001/api';

interface ApiResponse<T> {
  success?: boolean;
  data?: T;
  message?: string;
  error?: string;
}

/**
 * Make API request with automatic fallback and retry
 */
async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const token = localStorage.getItem('token') || localStorage.getItem('accessToken');
  
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const requestOptions: RequestInit = {
    ...options,
    headers,
    signal: AbortSignal.timeout(10000), // 10 second timeout
  };

  // Try primary endpoint first (via proxy)
  try {
    const response = await fetch(`${API_BASE}${endpoint}`, requestOptions);
    
    if (response.ok) {
      const data = await response.json();
      console.log(`✅ Admin API response for ${endpoint}:`, data);
      
      // Check if response has success flag
      if (data.success === false) {
        return {
          success: false,
          message: data.message || data.error || 'Request failed',
          error: data.error,
        };
      }
      
      return {
        success: true,
        data: data,
      };
    } else {
      const errorData = await response.json().catch(() => ({
        message: `HTTP ${response.status}: ${response.statusText}`,
      }));
      
      console.error(`❌ Admin API error for ${endpoint}:`, errorData);
      
      return {
        success: false,
        message: errorData.message || errorData.error || 'Request failed',
        error: errorData.error,
      };
    }
  } catch (error: any) {
    console.warn(`Primary Admin API call failed for ${endpoint}, trying fallback...`, error);
    
    // Try fallback endpoint (direct connection)
    try {
      const response = await fetch(`${FALLBACK_BASE}${endpoint}`, requestOptions);
      
      if (response.ok) {
        const data = await response.json();
        console.log(`✅ Fallback Admin API response for ${endpoint}:`, data);
        
        // Check if response has success flag
        if (data.success === false) {
          return {
            success: false,
            message: data.message || data.error || 'Request failed',
            error: data.error,
          };
        }
        
        return {
          success: true,
          data: data,
        };
      } else {
        const errorData = await response.json().catch(() => ({
          message: `HTTP ${response.status}: ${response.statusText}`,
        }));
        
        console.error(`❌ Fallback Admin API error for ${endpoint}:`, errorData);
        
        return {
          success: false,
          message: errorData.message || errorData.error || 'Request failed',
          error: errorData.error,
        };
      }
    } catch (fallbackError: any) {
      console.error(`Fallback Admin API call also failed for ${endpoint}:`, fallbackError);
      
      return {
        success: false,
        message: fallbackError.message || 'Network error: Unable to connect to server',
        error: fallbackError.message,
      };
    }
  }
}

/**
 * Admin API functions
 */
export const adminApi = {
  /**
   * Get admin dashboard data
   */
  async getDashboard() {
    return apiRequest<any>('/admin/dashboard');
  },

  /**
   * Get all vendors
   */
  async getAllVendors() {
    return apiRequest<{ vendors: any[] }>('/admin/vendors');
  },

  /**
   * Get all users
   */
  async getAllUsers() {
    return apiRequest<{ users: any[] }>('/admin/users');
  },

  /**
   * Update vendor status
   */
  async updateVendorStatus(vendorId: string, status: string) {
    return apiRequest<any>(`/admin/vendors/${vendorId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  /**
   * Get vendor details
   */
  async getVendorDetails(vendorId: string) {
    return apiRequest<any>(`/admin/vendors/${vendorId}`);
  },
};

export default adminApi;

