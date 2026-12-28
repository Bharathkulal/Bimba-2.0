import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  clearMonitoringEvents,
  getMonitoringEvents,
  recordApiFailure,
  recordRuntimeError,
} from '../monitoring';
import ErrorBoundary from '../../components/common/ErrorBoundary';

function Boom() {
  throw new Error('Synthetic UI crash for ErrorBoundary test');
}

describe('frontend monitoring utility', () => {
  it('redacts sensitive tokens and URIs from runtime errors', () => {
    clearMonitoringEvents();
    recordRuntimeError(
      new Error('Auth failed Bearer secret.jwt.token mongodb+srv://u:pw@host/db password=xyz'),
      'test'
    );
    const events = getMonitoringEvents();
    expect(events).toHaveLength(1);
    expect(events[0].message).not.toContain('secret.jwt.token');
    expect(events[0].message).not.toContain('pw@host');
    expect(events[0].message).not.toContain('password=xyz');
  });

  it('strips query parameters when recording failed API requests', () => {
    clearMonitoringEvents();
    recordApiFailure({
      url: 'https://bimba-ai-backend.onrender.com/api/v1/auth/me?token=secret123',
      method: 'get',
      status: 503,
      durationMs: 142.8,
      requestId: 'req-abc',
    });
    const [evt] = getMonitoringEvents();
    expect(evt.category).toBe('api_failure');
    expect(evt.method).toBe('GET');
    expect(evt.path).toBe('https://bimba-ai-backend.onrender.com/api/v1/auth/me');
    expect(evt.path).not.toContain('secret123');
    expect(evt.duration_ms).toBe(143);
    expect(evt.request_id).toBe('req-abc');
  });
});

describe('ErrorBoundary', () => {
  it('catches render errors, records telemetry, and renders recovery UI without stack trace', () => {
    clearMonitoringEvents();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );

    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload page/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /go home/i })).toBeInTheDocument();
    expect(screen.queryByText(/synthetic ui crash/i)).not.toBeInTheDocument();
    expect(getMonitoringEvents()[0].source).toBe('react_error_boundary');

    errSpy.mockRestore();
  });
});
