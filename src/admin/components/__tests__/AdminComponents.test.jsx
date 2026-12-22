import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Users } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import StatCard from '../StatCard';
import AdminPagination from '../AdminPagination';
import ConfirmActionModal from '../ConfirmActionModal';
import SystemStatus from '../SystemStatus';
import AIOverviewCard from '../AIOverviewCard';
import RecentUsersTable from '../RecentUsersTable';

describe('StatCard', () => {
  it('renders formatted value and positive growth badge', () => {
    render(<StatCard label="Total Students" value={1250} icon={Users} growthPct={12.5} comparisonLabel="vs last 30d" />);
    expect(screen.getByText('Total Students')).toBeInTheDocument();
    expect(screen.getByText('1,250')).toBeInTheDocument();
    expect(screen.getByText('+12.5%')).toBeInTheDocument();
    expect(screen.getByText('vs last 30d')).toBeInTheDocument();
  });

  it('shows honest "No prior data" when growthPct is null', () => {
    render(<StatCard label="AI Requests" value={42} icon={Users} growthPct={null} />);
    expect(screen.getByText('No prior data')).toBeInTheDocument();
  });
});

describe('AdminPagination', () => {
  it('hides when total is 0 and enforces prev/next boundaries', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AdminPagination page={1} totalPages={1} total={0} onPageChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /next page/i })).not.toBeInTheDocument();

    const onPageChange = vi.fn();
    rerender(<AdminPagination page={1} totalPages={3} total={45} onPageChange={onPageChange} />);
    expect(screen.getByRole('button', { name: /previous page/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /next page/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});

describe('ConfirmActionModal', () => {
  it('collects trimmed audit note and calls onConfirm/onCancel', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmActionModal
        open
        title="Suspend Account"
        description="This temporarily prevents login."
        confirmLabel="Suspend"
        showReason
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    expect(screen.getByRole('dialog', { name: /suspend account/i })).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/optional note/i), '  Policy violation  ');
    await user.click(screen.getByRole('button', { name: /^suspend$/i }));
    expect(onConfirm).toHaveBeenCalledWith('Policy violation');

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('SystemStatus', () => {
  it('renders live service health statuses and retry action', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <SystemStatus
        onRetry={onRetry}
        health={{
          overall_status: 'degraded',
          services: [
            { key: 'fastapi', name: 'FastAPI Backend', status: 'operational', message: 'Healthy', latency_ms: 4 },
            { key: 'mongodb', name: 'MongoDB Atlas', status: 'unavailable', message: 'Timeout', meta: { source: 'atlas' } },
          ],
        }}
      />
    );
    expect(screen.getByText('Degraded')).toBeInTheDocument();
    expect(screen.getByText('FastAPI Backend')).toBeInTheDocument();
    expect(screen.getByText('MongoDB Atlas')).toBeInTheDocument();
    expect(screen.getByText('4ms')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /re-check system status/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('AIOverviewCard', () => {
  it('displays Gemini -> Groq -> OpenRouter stats without exposing secrets', () => {
    render(
      <AIOverviewCard
        stats={{
          total_requests: 100,
          successful_requests: 95,
          failed_requests: 5,
          fallback_count: 8,
          current_provider: 'gemini',
          providers: [
            { id: 'gemini', name: 'Gemini', priority: 1, configured: true, model: 'gemini-2.0', successes: 90, failures: 2, avg_latency_ms: 320 },
            { id: 'groq', name: 'Groq', priority: 2, configured: true, model: 'llama-3.3', successes: 5, failures: 1, avg_latency_ms: 190 },
            { id: 'openrouter', name: 'OpenRouter', priority: 3, configured: false, model: 'auto', successes: 0, failures: 2, avg_latency_ms: null },
          ],
        }}
      />
    );
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText('95')).toBeInTheDocument();
    expect(screen.getByText('Gemini')).toBeInTheDocument();
    expect(screen.getByText('Missing')).toBeInTheDocument();
    expect(screen.getByText(/API keys are never exposed/i)).toBeInTheDocument();
  });
});

describe('RecentUsersTable', () => {
  it('renders rows, supports search callback, and opens student profile modal', async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    render(
      <RecentUsersTable
        search=""
        onSearchChange={onSearchChange}
        page={1}
        data={{
          total: 1,
          total_pages: 1,
          items: [
            {
              id: 'u1',
              full_name: 'Ananya Bhat',
              email: 'ananya@college.edu',
              department: 'BCA',
              college_name: 'BB Hegde College',
              role: 'student',
              is_active: true,
              created_at: '2026-12-01T10:00:00Z',
            },
          ],
        }}
      />
    );

    expect(screen.getAllByText('Ananya Bhat').length).toBeGreaterThan(0);
    await user.type(screen.getByLabelText(/search recent registered students/i), 'ananya');
    expect(onSearchChange).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /^view$/i }));
    expect(screen.getByRole('dialog', { name: /student profile details/i })).toBeInTheDocument();
    expect(screen.getByText('Active Account')).toBeInTheDocument();
  });

  it('shows empty state and error retry state clearly', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = render(<RecentUsersTable data={{ items: [], total: 0, total_pages: 1 }} />);
    expect(screen.getByText(/no students found/i)).toBeInTheDocument();

    rerender(<RecentUsersTable error="Network timeout" onRetry={onRetry} />);
    expect(screen.getByText('Network timeout')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
