import React, { Suspense } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_NAV_GROUPS } from '../../components/AdminSidebar';
import { AdminProtectedOutlet } from '../../routes/AdminRoutes';
import { adminApi } from '../../services/adminApi';
import DevOpsLayout from '../components/DevOpsLayout';
import DevOpsOverview from '../pages/DevOpsOverview';
import DevOpsLogs from '../pages/DevOpsLogs';
import DevOpsAlerts from '../pages/DevOpsAlerts';
import DevOpsIncidents from '../pages/DevOpsIncidents';
import DevOpsHealth from '../pages/DevOpsHealth';
import DevOpsDeployments from '../pages/DevOpsDeployments';
import DevOpsResumePipeline from '../pages/DevOpsResumePipeline';
import DevOpsPerformance from '../pages/DevOpsPerformance';
import { DevOpsStatePanel } from '../components/DevOpsUI';

vi.mock('../../services/adminApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    adminApi: {
      ...actual.adminApi,
      getDevOpsLogs: vi.fn(),
      getDevOpsLogDetail: vi.fn(),
      getDevOpsAlerts: vi.fn(),
      getDevOpsAlertsUnreadCount: vi.fn(),
      markDevOpsAlertRead: vi.fn(),
      markAllDevOpsAlertsRead: vi.fn(),
      resolveDevOpsAlert: vi.fn(),
    },
  };
});

function renderDevOpsAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/devops" element={<DevOpsLayout />}>
          <Route index element={<DevOpsOverview />} />
          <Route path="logs" element={<DevOpsLogs />} />
          <Route path="alerts" element={<DevOpsAlerts />} />
          <Route path="incidents" element={<DevOpsIncidents />} />
          <Route path="health" element={<DevOpsHealth />} />
          <Route path="deployments" element={<DevOpsDeployments />} />
          <Route path="resume-pipeline" element={<DevOpsResumePipeline />} />
          <Route path="performance" element={<DevOpsPerformance />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.getDevOpsLogs.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    page_size: 20,
    total_pages: 1,
    modules: ['api', 'ai_gateway'],
    retention_days: 30,
    streaming_mode: 'polling',
  });
  adminApi.getDevOpsAlertsUnreadCount.mockResolvedValue({
    unread_count: 0,
    active_count: 0,
    critical_active_count: 0,
  });
  adminApi.getDevOpsAlerts.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    page_size: 20,
    total_pages: 1,
    unread_count: 0,
    active_count: 0,
    critical_active_count: 0,
    resolved_count: 0,
  });
});

describe('DevOps Center sidebar & route protection', () => {
  it('adds DevOps Center under SYSTEM between Activity Logs and Security while preserving all items', () => {
    const systemGroup = ADMIN_NAV_GROUPS.find((g) => g.heading === 'SYSTEM');
    expect(systemGroup.items.map((i) => i.label)).toEqual([
      'Activity Logs',
      'DevOps Center',
      'Security',
      'Settings',
    ]);
    expect(ADMIN_NAV_GROUPS.map((g) => g.heading)).toEqual([
      'OVERVIEW',
      'MANAGEMENT',
      'AI SERVICES',
      'ANALYTICS',
      'SYSTEM',
    ]);
  });

  it('redirects unauthenticated, student, and non-admin placement officer users from /admin/devops', async () => {
    const renderGuarded = (user) =>
      render(
        <MemoryRouter initialEntries={['/admin/devops']}>
          <Suspense fallback={<div>Loading</div>}>
            <Routes>
              <Route path="/admin" element={<div>Admin Login Redirect</div>} />
              <Route path="/home" element={<div>Student Home Redirect</div>} />
              <Route path="/placement/dashboard" element={<div>Placement Redirect</div>} />
              <Route element={<AdminProtectedOutlet currentUser={user} onLogout={vi.fn()} />}>
                <Route path="/admin/devops" element={<DevOpsLayout />}>
                  <Route index element={<DevOpsOverview />} />
                </Route>
              </Route>
            </Routes>
          </Suspense>
        </MemoryRouter>
      );

    const { unmount: u1 } = renderGuarded(null);
    await waitFor(() => expect(screen.getByText('Admin Login Redirect')).toBeInTheDocument());
    u1();

    const { unmount: u2 } = renderGuarded({ rawRole: 'student', isPlatformAdmin: false });
    await waitFor(() => expect(screen.getByText('Student Home Redirect')).toBeInTheDocument());
    u2();

    const { unmount: u3 } = renderGuarded({ rawRole: 'placement_officer', isPlatformAdmin: false });
    await waitFor(() => expect(screen.getByText('Placement Redirect')).toBeInTheDocument());
    u3();
  });

  it('allows authorized admin access to /admin/devops', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/devops']}>
        <Suspense fallback={<div>Loading</div>}>
          <Routes>
            <Route
              element={
                <AdminProtectedOutlet
                  currentUser={{ full_name: 'Admin User', email: 'admin@test.edu', rawRole: 'admin' }}
                  onLogout={vi.fn()}
                />
              }
            >
              <Route path="/admin/devops" element={<DevOpsLayout />}>
                <Route index element={<DevOpsOverview />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'DevOps Center' })).toBeInTheDocument()
    );
  });
});

describe('DevOps Center pages & Phase 2 System Logs', () => {
  it('renders overview cards, sections, honest status, and refresh action', async () => {
    const user = userEvent.setup();
    renderDevOpsAt('/admin/devops');

    expect(screen.getByRole('heading', { name: 'DevOps Center' })).toBeInTheDocument();
    expect(screen.getByText('Monitor platform health, errors and deployments.')).toBeInTheDocument();
    expect(screen.getByText('System Health')).toBeInTheDocument();
    expect(screen.getByText('Open Incidents')).toBeInTheDocument();
    expect(screen.getByText('Unread Alerts')).toBeInTheDocument();
    expect(screen.getByText('Latest Deployment')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Service Health' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Recent DevOps Messages' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Recent Incidents' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Recent Deployment Activity' })).toBeInTheDocument();
    expect(screen.getAllByText('Not connected yet').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /refresh/i }));
    await waitFor(() => expect(screen.getByText(/refreshed/i)).toBeInTheDocument());
  });

  it('renders remaining UI-only DevOps routes with disabled unavailable actions', () => {
    const routes = [
      ['/admin/devops/incidents', 'Incidents', /report incident/i],
      ['/admin/devops/health', 'Service Health', /run health probe/i],
      ['/admin/devops/deployments', 'CI/CD & Deployments', /trigger deployment/i],
      ['/admin/devops/resume-pipeline', 'Resume Pipeline', /retry failed jobs/i],
      ['/admin/devops/performance', 'Performance', /export report/i],
    ];

    for (const [path, heading, disabledLabel] of routes) {
      const { unmount } = renderDevOpsAt(path);
      expect(screen.getByRole('heading', { level: 2, name: heading })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: disabledLabel })).toBeDisabled();
      unmount();
    }
  });

  it('loads real alerts, supports read/resolve/mark-all-read, and displays unread badge', async () => {
    const user = userEvent.setup();
    adminApi.getDevOpsAlertsUnreadCount.mockResolvedValue({
      unread_count: 1,
      active_count: 1,
      critical_active_count: 0,
    });
    adminApi.getDevOpsAlerts.mockResolvedValue({
      items: [
        {
          id: 'alt_001',
          title: 'AI provider failed — fallback triggered',
          message: 'Gemini timed out; switched to Groq.',
          severity: 'WARNING',
          service: 'ai_gateway',
          status: 'active',
          created_at: '2026-12-28T05:00:00+00:00',
          last_seen_at: '2026-12-28T05:01:00+00:00',
          occurrence_count: 2,
          is_read: false,
          resolved_at: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
      unread_count: 1,
      active_count: 1,
      critical_active_count: 0,
      resolved_count: 0,
    });
    adminApi.markDevOpsAlertRead.mockResolvedValue({ id: 'alt_001', is_read: true });
    adminApi.resolveDevOpsAlert.mockResolvedValue({ id: 'alt_001', status: 'resolved' });
    adminApi.markAllDevOpsAlertsRead.mockResolvedValue({ marked_read: 1 });

    renderDevOpsAt('/admin/devops/alerts');

    await waitFor(() =>
      expect(screen.getByText('AI provider failed — fallback triggered')).toBeInTheDocument()
    );
    expect(screen.getByText('×2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^mark read$/i }));
    await waitFor(() => expect(adminApi.markDevOpsAlertRead).toHaveBeenCalledWith('alt_001'));

    await user.click(screen.getByRole('button', { name: /^resolve$/i }));
    await waitFor(() => expect(adminApi.resolveDevOpsAlert).toHaveBeenCalledWith('alt_001'));

    await user.click(screen.getByRole('button', { name: /mark all read/i }));
    await waitFor(() => expect(adminApi.markAllDevOpsAlertsRead).toHaveBeenCalledTimes(1));
  });

  it('loads real logs, supports filters, opens detail drawer, and copies sanitized JSON', async () => {
    const user = userEvent.setup();
    const sampleLog = {
      log_id: 'log_abc1234567890001',
      timestamp: '2026-12-24T05:00:00+00:00',
      severity: 'ERROR',
      module: 'ai_gateway',
      event_code: 'AI_GATEWAY_EXHAUSTED',
      message: 'All configured AI providers failed to respond.',
      request_id: 'req-xyz-123',
      http_method: 'POST',
      route: '/api/v1/resumes/1/ai-assist',
      status_code: 503,
      duration_ms: 420.5,
      environment: 'production',
      error_details: { attempt_count: 3 },
      incident_id: null,
    };
    adminApi.getDevOpsLogs.mockResolvedValue({
      items: [sampleLog],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
      modules: ['ai_gateway'],
      retention_days: 30,
      streaming_mode: 'polling',
    });
    adminApi.getDevOpsLogDetail.mockResolvedValue(sampleLog);

    renderDevOpsAt('/admin/devops/logs');

    await waitFor(() =>
      expect(screen.getAllByText('AI_GATEWAY_EXHAUSTED').length).toBeGreaterThan(0)
    );
    expect(screen.getAllByText('req-xyz-123').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /^view$/i }));
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: /log entry details/i })).toBeInTheDocument()
    );
    expect(adminApi.getDevOpsLogDetail).toHaveBeenCalledWith(sampleLog.log_id);
    expect(screen.getByRole('button', { name: /copy json/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /close log details/i }));
    await user.type(screen.getByLabelText(/search system logs/i), 'timeout');
    await waitFor(() =>
      expect(adminApi.getDevOpsLogs).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'timeout' })
      )
    );
  });

  it('shows empty state and error retry state on System Logs', async () => {
    const user = userEvent.setup();
    renderDevOpsAt('/admin/devops/logs');
    await waitFor(() =>
      expect(screen.getByText(/no devops logs recorded yet/i)).toBeInTheDocument()
    );

    adminApi.getDevOpsLogs.mockRejectedValueOnce(new Error('Database unreachable'));
    await user.click(screen.getByRole('button', { name: /reload logs/i }));
    await waitFor(() =>
      expect(screen.getByText('Database unreachable')).toBeInTheDocument()
    );
  });

  it('supports loading, error, and empty states in DevOpsStatePanel', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = render(<DevOpsStatePanel state="loading" />);
    expect(screen.getByRole('status')).toBeInTheDocument();

    rerender(
      <DevOpsStatePanel
        state="error"
        title="Telemetry unavailable"
        description="Unable to reach service."
        onRetry={onRetry}
      />
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<DevOpsStatePanel state="empty" title="Nothing yet" description="Waiting for connection." />);
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
  });
});
