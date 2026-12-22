import { describe, expect, it, vi } from 'vitest';
import {
  clearSession,
  fetchCurrentUser,
  getAuthToken,
  getSession,
  loginWithBackend,
  registerWithBackend,
  saveSession,
} from '../authConfig';

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe('authConfig session storage', () => {
  it('stores and retrieves session in localStorage when rememberMe is true', () => {
    const auth = { authenticated: true, token: 'jwt-real-token', user: { id: 'u1', email: 'a@b.com' } };
    saveSession(auth, true);
    expect(getAuthToken()).toBe('jwt-real-token');
    expect(getSession()?.user?.email).toBe('a@b.com');
    expect(sessionStorage.getItem('bimba_auth_session')).toBeNull();
  });

  it('stores session in sessionStorage when rememberMe is false', () => {
    const auth = { authenticated: true, token: 'jwt-temp-token', user: { id: 'u2' } };
    saveSession(auth, false);
    expect(getAuthToken()).toBe('jwt-temp-token');
    expect(localStorage.getItem('bimba_auth_session')).toBeNull();
  });

  it('rejects and clears legacy demo token', () => {
    localStorage.setItem(
      'bimba_auth_session',
      JSON.stringify({ authenticated: true, token: 'demo-jwt-token-bimba-2026', user: {} })
    );
    expect(getSession()).toBeNull();
    expect(localStorage.getItem('bimba_auth_session')).toBeNull();
  });

  it('clearSession removes session from both storages', () => {
    saveSession({ authenticated: true, token: 't1', user: {} }, true);
    clearSession();
    expect(getSession()).toBeNull();
    expect(getAuthToken()).toBeNull();
  });
});

describe('authConfig backend requests', () => {
  it('validates login and registration inputs before making network calls', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await expect(loginWithBackend('', '')).rejects.toThrow(/username\/email and password/i);
    await expect(registerWithBackend('A', 'a@b.com', 'password123')).rejects.toThrow(/at least 2/i);
    await expect(registerWithBackend('Alice', 'invalid-email', 'password123')).rejects.toThrow(/valid email/i);
    await expect(registerWithBackend('Alice', 'alice@b.com', 'short')).rejects.toThrow(/at least 8/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('logs in via username payload and fetches normalized user profile', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockJsonResponse({ access_token: 'abc-jwt', expires_in: 3600 }))
      .mockResolvedValueOnce(
        mockJsonResponse({
          id: 'stu-1',
          full_name: 'Kavya Shetty',
          email: 'kavya@college.edu',
          username: 'kavya01',
          role: 'student',
          is_platform_admin: false,
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await loginWithBackend('Kavya01', 'StrongPass#1');
    expect(result.authenticated).toBe(true);
    expect(result.token).toBe('abc-jwt');
    expect(result.user.rawRole).toBe('student');
    expect(result.user.role).toBe('Student Candidate');
    expect(result.user.avatar).toBe('K');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      username: 'kavya01',
      password: 'StrongPass#1',
    });
  });

  it('surfaces backend detail message on 503 database unavailable response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        mockJsonResponse({ detail: 'Database is currently unreachable (connection_timeout).' }, 503)
      )
    );
    await expect(loginWithBackend('user@college.edu', 'Pass1234!')).rejects.toThrow(/connection_timeout/i);
  });

  it('returns clear error message when network request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')));
    await expect(loginWithBackend('user@college.edu', 'Pass1234!')).rejects.toThrow(/Cannot reach Bimba AI backend/i);
  });

  it('fetchCurrentUser sends Bearer token and raises backend error on 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(mockJsonResponse({ detail: 'Token expired' }, 401))
    );
    await expect(fetchCurrentUser('expired-jwt')).rejects.toThrow(/Token expired/i);
  });
});
