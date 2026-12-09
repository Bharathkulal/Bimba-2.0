/**
 * src/services/placementApi.js
 * ----------------------------
 * Authenticated API client for the Placement Officer Portal (`/api/placement/*`).
 */
import { API_BASE_URL, clearSession, getAuthToken } from '../config/authConfig';
import { ApiError } from './resumeApi';

async function placementRequest(path, options = {}) {
  const token = getAuthToken();
  if (!token) {
    throw new ApiError('Please sign in to access the Placement Officer Portal.', 401);
  }

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      'Cannot reach Bimba AI backend server. Ensure FastAPI is running on port 8000.',
      0
    );
  }

  if (res.status === 401) {
    clearSession();
    throw new ApiError('Your session has expired. Please sign in again.', 401);
  }

  if (!res.ok) {
    let msg = '';
    const rawText = await res.text().catch(() => '');
    try {
      const parsed = rawText ? JSON.parse(rawText) : null;
      if (typeof parsed?.detail === 'string') msg = parsed.detail;
      else if (Array.isArray(parsed?.detail)) {
        msg = parsed.detail.map((d) => d.msg || JSON.stringify(d)).join('; ');
      }
    } catch {
      // ignore non-JSON proxy error
    }
    if (!msg) {
      msg =
        res.status === 403
          ? 'Access denied. Placement Officer role required.'
          : `Request failed (${res.status})`;
    }
    throw new ApiError(msg, res.status);
  }

  return res.json();
}

export const placementApi = {
  getDashboard(academicYear = '') {
    const qs = academicYear ? `?academic_year=${encodeURIComponent(academicYear)}` : '';
    return placementRequest(`/api/placement/dashboard${qs}`);
  },

  getProfile() {
    return placementRequest('/api/placement/profile');
  },

  getSettings() {
    return placementRequest('/api/placement/settings');
  },

  updateSettings(payload) {
    return placementRequest('/api/placement/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};
