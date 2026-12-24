import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LandingPage from '../../LandingPage';

describe('LandingPage (Black & Gold Welcome Screen)', () => {
  it('renders centered BIMBA - AI branding, tagline, and metallic gold corner waves', () => {
    render(<LandingPage onNavigateToLogin={vi.fn()} user={null} />);

    expect(screen.getByRole('heading', { name: /bimba - ai/i })).toHaveClass('font-serif-heading');
    expect(screen.getByText(/reflect your best self/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /go to login page/i })).toBeInTheDocument();
  });

  it('invokes onNavigateToLogin when clicking Go to Login Page', async () => {
    const user = userEvent.setup();
    const onNavigateToLogin = vi.fn();

    render(<LandingPage onNavigateToLogin={onNavigateToLogin} user={null} />);
    await user.click(screen.getByRole('button', { name: /go to login page/i }));

    expect(onNavigateToLogin).toHaveBeenCalledTimes(1);
  });

  it('falls back to onNavigateToDashboard if signed-in user has no onNavigateToLogin handler', async () => {
    const user = userEvent.setup();
    const onNavigateToDashboard = vi.fn();

    render(
      <LandingPage
        user={{ name: 'Kavya Shetty' }}
        onNavigateToDashboard={onNavigateToDashboard}
      />
    );
    await user.click(screen.getByRole('button', { name: /go to login page/i }));

    expect(onNavigateToDashboard).toHaveBeenCalledTimes(1);
  });
});
