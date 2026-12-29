import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from '../LoginPage';
import PortalLoginPage from '../PortalLoginPage';
import { getAuthToken } from '../../config/authConfig';

vi.mock('../../pages/HomePage', () => ({
  default: () => null,
  prefetchHomeData: vi.fn(),
}));

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe('LoginPage (Student Auth UI)', () => {
  it('hides testing credentials box by default and allows normal sign in', async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(mockJsonResponse({ access_token: 'stu-jwt', expires_in: 3600 }))
        .mockResolvedValueOnce(
          mockJsonResponse({
            id: 'stu-10',
            full_name: 'Asha Rao',
            email: 'asha@college.edu',
            role: 'student',
          })
        )
    );

    render(<LoginPage onLoginSuccess={onLoginSuccess} onBackToHome={vi.fn()} />);

    expect(screen.queryByText(/testing credentials/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /fill student/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/new to bimba ai/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create an account/i })).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText('BCA23001'), 'asha@college.edu');
    await user.type(screen.getByPlaceholderText('DD-MM-YYYY'), 'StrongPass1!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledTimes(1));
    expect(onLoginSuccess.mock.calls[0][0].email).toBe('asha@college.edu');
    expect(getAuthToken()).toBe('stu-jwt');
  });

  it('displays BCA23001 and DD-MM-YYYY placeholders without create account option', () => {
    render(<LoginPage onLoginSuccess={vi.fn()} onBackToHome={vi.fn()} />);

    expect(screen.getByPlaceholderText('BCA23001')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('DD-MM-YYYY')).toBeInTheDocument();
    expect(screen.queryByText(/new to bimba ai/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create an account/i })).not.toBeInTheDocument();
  });

  it('displays server error feedback when credentials are invalid', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(mockJsonResponse({ detail: 'Incorrect email or password.' }, 401))
    );

    render(<LoginPage onLoginSuccess={vi.fn()} onBackToHome={vi.fn()} />);

    await user.type(screen.getByPlaceholderText('BCA23001'), 'bad@college.edu');
    await user.type(screen.getByPlaceholderText('DD-MM-YYYY'), 'wrongpass');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/incorrect email or password/i)).toBeInTheDocument();
    expect(getAuthToken()).toBeNull();
  });
});

describe('PortalLoginPage (Admin & Placement Auth UI)', () => {
  it('blocks a student account from signing into the Admin Portal and clears session', async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(mockJsonResponse({ access_token: 'stu-token', expires_in: 3600 }))
        .mockResolvedValueOnce(
          mockJsonResponse({
            id: 'stu-1',
            full_name: 'Student User',
            email: 'student@college.edu',
            role: 'student',
            is_platform_admin: false,
          })
        )
    );

    render(
      <MemoryRouter>
        <PortalLoginPage portal="admin" onLoginSuccess={onLoginSuccess} />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/administrator email or username/i), 'student@college.edu');
    await user.type(screen.getByLabelText(/^password$/i), 'ValidPass123!');
    await user.click(screen.getByRole('button', { name: /sign in to admin panel/i }));

    expect(await screen.findByText(/administrator authorization is required/i)).toBeInTheDocument();
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect(getAuthToken()).toBeNull();
  });

  it('allows an authorized placement officer to sign into the Placement Portal', async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(mockJsonResponse({ access_token: 'tpo-token', expires_in: 3600 }))
        .mockResolvedValueOnce(
          mockJsonResponse({
            id: 'tpo-1',
            full_name: 'Placement Officer',
            email: 'tpo@college.edu',
            role: 'placement_officer',
          })
        )
    );

    render(
      <MemoryRouter>
        <PortalLoginPage portal="placement" onLoginSuccess={onLoginSuccess} />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/officer email or username/i), 'tpo@college.edu');
    await user.type(screen.getByLabelText(/^password$/i), 'OfficerPass123!');
    await user.click(screen.getByRole('button', { name: /sign in to placement portal/i }));

    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledTimes(1));
    expect(getAuthToken()).toBe('tpo-token');
  });

  it('validates empty form submission without calling backend', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    render(
      <MemoryRouter>
        <PortalLoginPage portal="placement" onLoginSuccess={vi.fn()} />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /sign in to placement portal/i }));
    expect(await screen.findByText(/please enter both your email\/username and password/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
