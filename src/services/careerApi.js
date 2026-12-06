/**
 * src/services/careerApi.js
 * -------------------------
 * Authenticated API client for Dashboard, AI Career Assistant, Jobs & Internships, and Profile.
 */
import { API_BASE_URL, clearSession, getAuthToken, getSession, loginWithBackend, saveSession, DEMO_CREDENTIALS } from '../config/authConfig';
import { ApiError } from './resumeApi';

async function resolveValidToken() {
  let token = getAuthToken();
  if (token === 'demo-jwt-token-bimba-2026') {
    try {
      const upgraded = await loginWithBackend(DEMO_CREDENTIALS.username, DEMO_CREDENTIALS.password);
      if (upgraded?.token && upgraded.token !== 'demo-jwt-token-bimba-2026') {
        saveSession(upgraded, true);
        token = upgraded.token;
      }
    } catch {
      // Backend still offline; keep existing token for error handling below
    }
  }
  return token;
}

async function careerRequest(path, options = {}) {
  const token = await resolveValidToken();
  if (!token) {
    throw new ApiError('Please sign in with a valid account to load your data.', 401);
  }

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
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
    const sess = getSession();
    if (!sess?.isDemoSession) {
      clearSession();
    }
    throw new ApiError('Your session has expired. Please sign in again.', 401);
  }

  if (!res.ok) {
    let msg = '';
    const rawText = await res.text().catch(() => '');
    try {
      const data = rawText ? JSON.parse(rawText) : null;
      if (typeof data?.detail === 'string') msg = data.detail;
      else if (Array.isArray(data?.detail)) {
        msg = data.detail.map((d) => d.msg || JSON.stringify(d)).join('; ');
      }
    } catch {
      // ignore non-JSON body (e.g., Vite proxy ECONNREFUSED 500)
    }
    if (!msg) {
      if (res.status === 500 || res.status === 502 || res.status === 504) {
        msg = 'Backend API server is offline on port 8000. Start FastAPI (uvicorn app.main:app --port 8000) and click Retry.';
      } else {
        msg = `Request failed (${res.status})`;
      }
    }
    throw new ApiError(msg, res.status);
  }

  if (res.status === 204) return null;
  return res.json();
}

export const dashboardApi = {
  getSummary() {
    return careerRequest('/api/v1/dashboard/');
  },
};

export const aiAssistantApi = {
  listConversations() {
    return careerRequest('/api/v1/ai-assistant/conversations');
  },

  getConversation(id) {
    return careerRequest(`/api/v1/ai-assistant/conversations/${id}`);
  },

  deleteConversation(id) {
    return careerRequest(`/api/v1/ai-assistant/conversations/${id}`, {
      method: 'DELETE',
    });
  },

  sendMessage({ message, conversationId = null, resumeId = null, regenerate = false, file = null }) {
    const form = new FormData();
    form.append('message', message);
    if (conversationId) form.append('conversation_id', conversationId);
    if (resumeId) form.append('resume_id', resumeId);
    form.append('regenerate', regenerate ? 'true' : 'false');
    if (file) form.append('file', file);

    return careerRequest('/api/v1/ai-assistant/chat', {
      method: 'POST',
      body: form,
    });
  },
};

export const jobsApi = {
  listJobs(params = {}) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.jobType && params.jobType !== 'all') qs.set('job_type', params.jobType);
    if (params.workMode && params.workMode !== 'all') qs.set('work_mode', params.workMode);
    if (params.location) qs.set('location', params.location);
    if (params.savedOnly) qs.set('saved_only', 'true');
    if (params.appliedOnly) qs.set('applied_only', 'true');
    if (params.autoSync) qs.set('auto_sync', 'true');
    const queryStr = qs.toString();
    return careerRequest(`/api/v1/jobs/${queryStr ? `?${queryStr}` : ''}`);
  },

  syncLiveJobs() {
    return careerRequest('/api/v1/jobs/sync', { method: 'POST' });
  },

  saveJob(jobId) {
    return careerRequest(`/api/v1/jobs/${jobId}/save`, { method: 'POST' });
  },

  unsaveJob(jobId) {
    return careerRequest(`/api/v1/jobs/${jobId}/save`, { method: 'DELETE' });
  },

  applyToJob(jobId, payload = {}) {
    return careerRequest(`/api/v1/jobs/${jobId}/apply`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const profileApi = {
  getProfile() {
    return careerRequest('/api/v1/profile/');
  },

  updateProfile(payload) {
    return careerRequest('/api/v1/profile/', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};
