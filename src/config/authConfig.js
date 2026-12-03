/**
 * BIMBA AI 2.0 — Authentication Configuration
 * -------------------------------------------
 * Primary: Real FastAPI + MongoDB JWT Auth:
 *   POST /api/v1/auth/register
 *   POST /api/v1/auth/login
 *   GET  /api/v1/auth/me
 *
 * Fallback for quick UI access when using demo credentials (`admin` / `Bimba@123`):
 *   - If backend is online, logs into (or auto-registers) `admin@bimba.ai` so a real JWT is issued.
 *   - If backend is offline/unreachable, falls back to local demo session so user can still preview the portal.
 */

const SESSION_KEY = 'bimba_auth_session';
export const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export const DEMO_CREDENTIALS = {
  username: 'admin',
  password: 'Bimba@123',
  email: 'admin@bimba.ai',
  userProfile: {
    name: 'Admin Student',
    full_name: 'Admin Student',
    role: 'Student Candidate',
    college: 'Dr. B. B. Hegde First Grade College, Kundapura',
    email: 'admin@bimba.ai',
    avatar: 'A',
    program: 'BCA AI & ML',
    batch: '2026',
    atsScore: 94,
  },
};

async function parseErrorResponse(res, fallbackMsg) {
  try {
    const data = await res.json();
    if (typeof data?.detail === 'string') return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((d) => d.msg || JSON.stringify(d)).join('; ');
    }
    return data?.message || fallbackMsg;
  } catch {
    return fallbackMsg;
  }
}

export async function fetchCurrentUser(accessToken) {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    const msg = await parseErrorResponse(res, 'Failed to verify user session.');
    throw new Error(msg);
  }
  const profile = await res.json();
  return {
    id: profile.id,
    name: profile.full_name,
    full_name: profile.full_name,
    email: profile.email,
    role: profile.role === 'student' ? 'Student Candidate' : profile.role,
    college: 'Dr. B. B. Hegde First Grade College, Kundapura',
    program: 'BCA AI & ML',
    avatar: (profile.full_name || profile.email || 'U').charAt(0).toUpperCase(),
  };
}

function isDemoMatch(identifier, password) {
  const idLower = (identifier || '').trim().toLowerCase();
  return (
    (idLower === DEMO_CREDENTIALS.username.toLowerCase() ||
      idLower === DEMO_CREDENTIALS.email.toLowerCase()) &&
    password === DEMO_CREDENTIALS.password
  );
}

export async function loginWithBackend(identifier, password) {
  const trimmedId = (identifier || '').trim();
  const trimmedPass = password || '';

  if (!trimmedId || !trimmedPass) {
    throw new Error('Please enter both username/email and password.');
  }

  const demoMatch = isDemoMatch(trimmedId, trimmedPass);
  const backendEmail =
    trimmedId.toLowerCase() === DEMO_CREDENTIALS.username.toLowerCase()
      ? DEMO_CREDENTIALS.email
      : trimmedId.toLowerCase();

  if (!backendEmail.includes('@')) {
    throw new Error('Please enter a valid email address (or use demo username "admin").');
  }

  try {
    let res = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: backendEmail, password: trimmedPass }),
    });

    // If demo credentials are used on a fresh database, auto-provision the demo account
    if (!res.ok && res.status === 401 && demoMatch) {
      const regRes = await fetch(`${API_BASE_URL}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: DEMO_CREDENTIALS.userProfile.full_name,
          email: DEMO_CREDENTIALS.email,
          password: DEMO_CREDENTIALS.password,
        }),
      });
      if (regRes.ok) {
        const regToken = await regRes.json();
        const user = await fetchCurrentUser(regToken.access_token);
        return {
          authenticated: true,
          isDemoSession: false,
          user,
          token: regToken.access_token,
          expiresIn: regToken.expires_in,
          timestamp: new Date().toISOString(),
        };
      }
    }

    if (!res.ok) {
      if (demoMatch && res.status >= 500) {
        // Backend running without DB configured yet -> allow demo UI login
        return {
          authenticated: true,
          isDemoSession: true,
          user: DEMO_CREDENTIALS.userProfile,
          token: 'demo-jwt-token-bimba-2026',
          timestamp: new Date().toISOString(),
        };
      }
      const msg = await parseErrorResponse(res, 'Incorrect email or password.');
      throw new Error(msg);
    }

    const tokenData = await res.json();
    const user = await fetchCurrentUser(tokenData.access_token);

    return {
      authenticated: true,
      isDemoSession: false,
      user,
      token: tokenData.access_token,
      expiresIn: tokenData.expires_in,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    // If backend is unreachable AND user entered demo credentials, allow local demo login
    if (demoMatch && !(err instanceof Error && err.message.includes('Incorrect'))) {
      return {
        authenticated: true,
        isDemoSession: true,
        user: DEMO_CREDENTIALS.userProfile,
        token: 'demo-jwt-token-bimba-2026',
        timestamp: new Date().toISOString(),
      };
    }
    if (err instanceof TypeError) {
      throw new Error(
        'Cannot reach Bimba AI backend server. Start FastAPI on port 8000 or sign in with demo credentials (admin / Bimba@123).'
      );
    }
    throw err;
  }
}

export async function registerWithBackend(fullName, email, password) {
  const cleanName = (fullName || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPass = password || '';

  if (cleanName.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }
  if (!cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanPass.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  let res;
  try {
    res = await fetch(`${API_BASE_URL}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: cleanName,
        email: cleanEmail,
        password: cleanPass,
      }),
    });
  } catch {
    throw new Error('Cannot reach Bimba AI backend server. Ensure FastAPI is running on port 8000.');
  }

  if (!res.ok) {
    const msg = await parseErrorResponse(res, 'Registration failed. Please verify your details.');
    throw new Error(msg);
  }

  const tokenData = await res.json();
  const user = await fetchCurrentUser(tokenData.access_token);

  return {
    authenticated: true,
    isDemoSession: false,
    user,
    token: tokenData.access_token,
    expiresIn: tokenData.expires_in,
    timestamp: new Date().toISOString(),
  };
}

export function saveSession(authData, rememberMe = true) {
  try {
    clearSession();
    const dataStr = JSON.stringify(authData);
    if (rememberMe) {
      localStorage.setItem(SESSION_KEY, dataStr);
    } else {
      sessionStorage.setItem(SESSION_KEY, dataStr);
    }
  } catch (err) {
    console.warn('Session storage error:', err);
  }
}

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.authenticated || !parsed?.token) {
      return null;
    }
    return parsed;
  } catch (err) {
    console.warn('Session retrieval error:', err);
    return null;
  }
}

export function getAuthToken() {
  const session = getSession();
  return session?.token || null;
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch (err) {
    console.warn('Session clearing error:', err);
  }
}
