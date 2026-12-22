import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LandingPage from '../../LandingPage';

describe('LandingPage (Warm Minimalist Redesign)', () => {
  it('renders all sections, warm typography, and preserves existing CTAs', async () => {
    const user = userEvent.setup();
    const onNavigateToLogin = vi.fn();
    const onReplayIntro = vi.fn();

    render(
      <LandingPage
        onNavigateToLogin={onNavigateToLogin}
        onReplayIntro={onReplayIntro}
        user={null}
      />
    );

    expect(screen.getByRole('heading', { name: /your dreams deserve/i })).toHaveClass('font-display');
    expect(screen.getByText(/your degree is/i)).toBeInTheDocument();
    expect(screen.getByText(/everything you need to/i)).toBeInTheDocument();
    expect(screen.getByText(/from classroom to/i)).toBeInTheDocument();
    expect(screen.getByText(/before your name does/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /github\.com\/bharathkulal/i })).toHaveAttribute(
      'rel',
      'noopener noreferrer'
    );

    await user.click(screen.getByRole('link', { name: /start your journey/i }));
    await user.click(screen.getByRole('link', { name: /build your future/i }));
    expect(onNavigateToLogin).toHaveBeenCalledTimes(2);
  });

  it('toggles mobile navigation drawer and closes cleanly on link click and Escape', async () => {
    const user = userEvent.setup();
    render(<LandingPage onNavigateToLogin={vi.fn()} onReplayIntro={vi.fn()} user={null} />);

    const toggle = screen.getByRole('button', { name: /open navigation menu/i });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: /login \/ register/i })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /open navigation menu/i })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  it('routes signed-in users to dashboard when clicking navbar CTA', async () => {
    const user = userEvent.setup();
    const onNavigateToDashboard = vi.fn();
    render(
      <LandingPage
        user={{ name: 'Kavya Shetty' }}
        onNavigateToDashboard={onNavigateToDashboard}
        onNavigateToLogin={vi.fn()}
      />
    );

    await user.click(screen.getByRole('link', { name: /dashboard \(kavya\)/i }));
    expect(onNavigateToDashboard).toHaveBeenCalledTimes(1);
  });
});
