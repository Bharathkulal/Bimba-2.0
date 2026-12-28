import { describe, expect, it, vi } from 'vitest';
import { clearSession, getAuthToken, loginWithBackend, saveSession } from '../../config/authConfig';
import { resumeApi } from '../resumeApi';
import { dashboardApi } from '../careerApi';
import { adminApi } from '../../admin/services/adminApi';

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe('API client integration & critical user flow', () => {
  it('blocks unauthenticated requests locally before calling backend', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await expect(resumeApi.listResumes()).rejects.toMatchObject({ status: 401 });
    await expect(dashboardApi.getSummary()).rejects.toMatchObject({ status: 401 });
    await expect(adminApi.getOverview()).rejects.toMatchObject({ status: 401 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('clears stored session on 401 responses across API clients', async () => {
    saveSession({ authenticated: true, token: 'stale-jwt', user: { id: 'u1' } }, true);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(mockJsonResponse({ detail: 'Expired' }, 401))
    );

    await expect(adminApi.getOverview()).rejects.toMatchObject({ status: 401 });
    expect(getAuthToken()).toBeNull();
  });

  it('executes full login -> dashboard fetch -> resume list -> logout client flow', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockJsonResponse({ access_token: 'flow-jwt', expires_in: 3600 }))
      .mockResolvedValueOnce(
        mockJsonResponse({ id: 'stu-flow', full_name: 'Dev Student', email: 'dev@college.edu', role: 'student' })
      )
      .mockResolvedValueOnce(mockJsonResponse({ resumes_count: 2, applications_count: 1 }))
      .mockResolvedValueOnce(mockJsonResponse([{ id: 'r1', title: 'Software Engineer CV' }]));
    vi.stubGlobal('fetch', fetchMock);

    // 1. Login
    const session = await loginWithBackend('dev@college.edu', 'SecurePass9!');
    saveSession(session, true);
    expect(getAuthToken()).toBe('flow-jwt');

    // 2. Dashboard fetch carries Bearer token
    const summary = await dashboardApi.getSummary();
    expect(summary.resumes_count).toBe(2);
    expect(fetchMock.mock.calls[2][1].headers.get('Authorization')).toBe('Bearer flow-jwt');

    // 3. Resume list fetch carries Bearer token
    const resumes = await resumeApi.listResumes();
    expect(resumes[0].title).toBe('Software Engineer CV');
    expect(fetchMock.mock.calls[3][1].headers.get('Authorization')).toBe('Bearer flow-jwt');

    // 4. Logout clears session
    clearSession();
    expect(getAuthToken()).toBeNull();
  });

  it('surfaces 403 authorization error on adminApi cleanly', async () => {
    saveSession({ authenticated: true, token: 'student-jwt', user: { id: 'u1', rawRole: 'student' } }, true);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(mockJsonResponse({ detail: 'Admin access required' }, 403))
    );

    await expect(adminApi.getOverview()).rejects.toThrow(/admin access required/i);
  });
});
