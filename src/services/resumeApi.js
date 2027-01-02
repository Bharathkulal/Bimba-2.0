/**
 * src/services/resumeApi.js
 * -------------------------
 * Authenticated API client for all Resume Management, Builder, Upload/Parse,
 * AI Assistant, Python ATS Analysis, Skill Gap/Job Matching, and PDF Export endpoints.
 */
import { API_BASE_URL, clearSession, getAuthToken, getUnreachableBackendMessage } from '../config/authConfig';

export class ApiError extends Error {
  constructor(message, status, detail = null) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function request(path, options = {}) {
  const token = getAuthToken();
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
    throw new ApiError(getUnreachableBackendMessage(), 0);
  }

  if (res.status === 401) {
    clearSession();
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

  extractResumeDocument(file, title = '', onProgress = null) {
    const token = getAuthToken();
    if (!token) {
      return Promise.reject(
        new ApiError('Authentication required. Please sign in to upload your resume.', 401)
      );
    }

    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}/api/v1/resumes/extract`, true);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && typeof onProgress === 'function') {
          const pct = Math.min(95, Math.round((evt.loaded / evt.total) * 100));
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        if (typeof onProgress === 'function') onProgress(100);
        if (xhr.status === 401) {
          clearSession();
          reject(new ApiError('Your session has expired. Please sign in again.', 401));
          return;
        }
        let data = null;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          data = null;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          const msg =
            typeof data?.detail === 'string'
              ? data.detail
              : xhr.status >= 500
              ? 'Server error during document extraction. Verify FastAPI is running on port 8000.'
              : `Extraction failed (${xhr.status})`;
          reject(new ApiError(msg, xhr.status, data?.detail));
        }
      };

      xhr.onerror = () => {
        reject(
          new ApiError('Unable to reach backend API server. Verify FastAPI is running on port 8000.', 0)
        );
      };

      xhr.send(formData);
    });
  },

  confirmExtractedResume(payload) {
    return request('/api/v1/resumes/extract/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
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

  // ── Phase 2: AI Parsing, Source Mapping & Content Verification ──────────────
  startPhase2Parse(id, { asyncMode = true } = {}) {
    const qs = asyncMode ? '?async_mode=true' : '';
    return request(`/api/v1/resumes/${id}/parse${qs}`, {
      method: 'POST',
    });
  },

  retryPhase2Parse(id, { asyncMode = true } = {}) {
    const qs = asyncMode ? '?async_mode=true' : '';
    return request(`/api/v1/resumes/${id}/parse/retry${qs}`, {
      method: 'POST',
    });
  },

  getPhase2ParseStatus(id) {
    return request(`/api/v1/resumes/${id}/parse-status`);
  },

  getPhase2Parsed(id) {
    return request(`/api/v1/resumes/${id}/parsed`);
  },

  getPhase2VerificationReport(id) {
    return request(`/api/v1/resumes/${id}/verification-report`);
  },

  getPhase2MissingContent(id) {
    return request(`/api/v1/resumes/${id}/missing-content`);
  },

  getPhase2SourceMapping(id) {
    return request(`/api/v1/resumes/${id}/source-mapping`);
  },

  updatePhase2Parsed(id, payload) {
    return request(`/api/v1/resumes/${id}/parsed`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  approvePhase2Parsed(id, payload = { confirm_review_acknowledged: true }) {
    return request(`/api/v1/resumes/${id}/parse/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // ── Phase 4: AI Decision Audit Log & Version Snapshots ────────────────────
  recordAiDecision(id, payload) {
    return request(`/api/v1/resumes/${id}/ai-assist/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listVersions(id) {
    return request(`/api/v1/resumes/${id}/versions`);
  },

  restoreVersion(id, versionId) {
    return request(`/api/v1/resumes/${id}/versions/${versionId}/restore`, {
      method: 'POST',
    });
  },

  // ── Phase 5: Multi-Page PDF / DOCX Generation Studio ─────────────────────
  getTemplates() {
    return request('/api/v1/resumes/templates');
  },

  saveCustomization(id, payload) {
    return request(`/api/v1/resumes/${id}/customization`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  previewLiveDocument(id, payload = null) {
    return request(`/api/v1/resumes/${id}/documents/preview-live`, {
      method: 'POST',
      body: payload ? JSON.stringify(payload) : undefined,
    });
  },

  generateDocument(id, payload = null) {
    return request(`/api/v1/resumes/${id}/documents/generate`, {
      method: 'POST',
      body: payload ? JSON.stringify(payload) : undefined,
    });
  },

  getGenerationStatus(id) {
    return request(`/api/v1/resumes/${id}/documents/status`);
  },

  listGeneratedDocuments(id) {
    return request(`/api/v1/resumes/${id}/documents`);
  },

  getGeneratedDocumentPreview(id, docId) {
    return request(`/api/v1/resumes/${id}/documents/${docId}/preview`);
  },

  async downloadGeneratedFile(id, docId, format = 'pdf', fallbackName = 'Resume') {
    const token = getAuthToken();
    if (!token) throw new ApiError('Authentication required.', 401);

    const res = await fetch(
      `${API_BASE_URL}/api/v1/resumes/${id}/documents/${docId}/download?format=${format}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) {
      clearSession();
      throw new ApiError('Session expired. Please sign in again.', 401);
    }
    if (!res.ok) {
      let detail = `Download failed (${res.status})`;
      try {
        const j = await res.json();
        if (typeof j?.detail === 'string') detail = j.detail;
      } catch {
        // ignore
      }
      throw new ApiError(detail, res.status);
    }

    const blob = await res.blob();
    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : `${fallbackName}.${format}`;

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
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
