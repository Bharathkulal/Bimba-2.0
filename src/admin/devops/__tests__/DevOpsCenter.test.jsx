import React, { Suspense } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ADMIN_NAV_GROUPS } from '../../components/AdminSidebar';
import { AdminProtectedOutlet } from '../../routes/AdminRoutes';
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

describe('DevOps Center pages & honest empty states', () => {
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

  it('renders every nested DevOps route with disabled unavailable actions', async () => {
    const user = userEvent.setup();
    const routes = [
      ['/admin/devops/logs', 'System Logs', /export logs/i],
      ['/admin/devops/alerts', 'Alerts & Messages', /mark all read/i],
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

    // Verify search filter & reset works on System Logs
    renderDevOpsAt('/admin/devops/logs');
    await user.type(screen.getByLabelText(/search system logs/i), 'timeout');
    expect(screen.getByText(/no connected logs match these filters/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reset/i }));
    expect(screen.getByText(/log stream is not connected yet/i)).toBeInTheDocument();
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
