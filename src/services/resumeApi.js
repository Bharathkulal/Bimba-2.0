/**
 * src/services/resumeApi.js
 * -------------------------
 * Authenticated API client for all Resume Management, Builder, Upload/Parse,
 * AI Assistant, Python ATS Analysis, Skill Gap/Job Matching, and PDF Export endpoints.
 */
import {
  API_BASE_URL,
  clearSession,
  DEMO_CREDENTIALS,
  getAuthToken,
  getSession,
  loginWithBackend,
  saveSession,
} from '../config/authConfig';

export class ApiError extends Error {
  constructor(message, status, detail = null) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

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
      // ignore if backend offline
    }
  }
  return token;
}

async function request(path, options = {}) {
  const token = await resolveValidToken();
  if (!token) {
    throw new ApiError('Authentication required. Please sign in to access your resumes.', 401);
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
      'Unable to reach backend API server. Verify FastAPI is running on port 8000.',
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
    let detail = null;
    const rawText = await res.text().catch(() => '');
    try {
      const data = rawText ? JSON.parse(rawText) : null;
      detail = data?.detail;
      if (typeof detail === 'string') {
        msg = detail;
      } else if (Array.isArray(detail)) {
        msg = detail.map((d) => d.msg || JSON.stringify(d)).join('; ');
      }
    } catch {
      // ignore JSON parse failure (e.g. Vite proxy ECONNREFUSED 500)
    }
    if (!msg) {
      if (res.status === 500 || res.status === 502 || res.status === 504) {
        msg = 'Backend API server is offline on port 8000. Start FastAPI (uvicorn app.main:app --port 8000) and retry.';
      } else {
        msg = `Request failed (${res.status})`;
      }
    }
    throw new ApiError(msg, res.status, detail);
  }

  if (res.status === 204) return null;
  return res.json();
}

export const DEFAULT_SECTION_ORDER = [
  'summary',
  'experience',
  'projects',
  'technical_skills',
  'education',
  'certifications',
  'achievements',
];

export function createEmptyResumeData(user = null) {
  return {
    personal_info: {
      full_name: user?.name || user?.full_name || '',
      email: user?.email || '',
      phone: '',
      location: '',
      headline: '',
      linkedin: '',
      github: '',
      portfolio: '',
    },
    summary_html: '',
    education: [],
    experience: [],
    projects: [],
    technical_skills: {
      languages: [],
      frameworks: [],
      tools: [],
      databases: [],
      soft_skills: [],
      all_skills: [],
    },
    certifications: [],
    achievements: [],
    custom_sections: [],
    section_order: [...DEFAULT_SECTION_ORDER],
    formatting: {
      template_id: 'technical-ats',
      font_family: 'inter',
      font_size: 'standard',
      accent_color: '#B8860B',
      section_spacing: 'normal',
    },
  };
}

export const resumeApi = {
  listResumes() {
    return request('/api/v1/resumes/');
  },

  createResume(payload) {
    return request('/api/v1/resumes/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  uploadAndParse(file, title = '', targetRole = '') {
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);
    if (targetRole) formData.append('target_role', targetRole);
    return request('/api/v1/resumes/upload', {
      method: 'POST',
      body: formData,
    });
  },

  confirmUploadedResume(payload) {
    return request('/api/v1/resumes/upload/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getResume(id) {
    return request(`/api/v1/resumes/${id}`);
  },

  updateResume(id, payload) {
    return request(`/api/v1/resumes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteResume(id) {
    return request(`/api/v1/resumes/${id}`, {
      method: 'DELETE',
    });
  },

  duplicateResume(id) {
    return request(`/api/v1/resumes/${id}/duplicate`, {
      method: 'POST',
    });
  },

  setDefaultResume(id) {
    return request(`/api/v1/resumes/${id}/set-default`, {
      method: 'POST',
    });
  },

  runAtsAnalysis(id, payload = {}) {
    return request(`/api/v1/resumes/${id}/ats-analyze`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getLatestAtsAnalysis(id) {
    return request(`/api/v1/resumes/${id}/ats-analysis`);
  },

  aiAssistSection(id, payload) {
    return request(`/api/v1/resumes/${id}/ai-assist`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  runPipeline(id) {
    return request(`/api/v1/resumes/${id}/pipeline`, {
      method: 'POST',
    });
  },

  getPipeline(id) {
    return request(`/api/v1/resumes/${id}/pipeline`);
  },

  async downloadResumePdf(id, filenameFallback = 'resume.pdf') {
    const token = getAuthToken();
    if (!token) {
      throw new ApiError('Authentication required.', 401);
    }

    const res = await fetch(`${API_BASE_URL}/api/v1/resumes/${id}/download`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      clearSession();
      throw new ApiError('Session expired. Please sign in again.', 401);
    }
    if (!res.ok) {
      throw new ApiError(`PDF export failed (${res.status}).`, res.status);
    }

    const blob = await res.blob();
    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : filenameFallback;

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};
