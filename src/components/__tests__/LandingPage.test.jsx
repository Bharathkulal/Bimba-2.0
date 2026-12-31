import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LandingPage from '../../LandingPage';

describe('LandingPage (Black & Gold Welcome Screen & Mobile Sections)', () => {
  it('renders centered BIMBA - AI branding, tagline, scroll indicator, and all sections', () => {
    render(<LandingPage onNavigateToLogin={vi.fn()} user={null} />);

    expect(screen.getByRole('heading', { name: /bimba - ai/i })).toHaveClass('font-serif-heading');
    expect(screen.getAllByText(/reflect your best self/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /enter platform/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /scroll to explore/i })).toBeInTheDocument();

    // New landing sections
    expect(screen.getByRole('heading', { name: /discover your future/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /one platform\.\s*endless possibilities\./i })).toBeInTheDocument();
    expect(screen.getByText('AI Resume Builder')).toBeInTheDocument();
    expect(screen.getByText('ATS Score Analysis')).toBeInTheDocument();
    expect(screen.getByText('AI Job Matching')).toBeInTheDocument();
    expect(screen.getByText('Skill Gap Analysis')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /from resume to career/i })).toBeInTheDocument();
    expect(screen.getByText('Upload Your Resume')).toBeInTheDocument();
    expect(screen.getByText('Build Your Future')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /more than a resume/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /ready to reflect your best self\?/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /get started/i })).toBeInTheDocument();
    expect(screen.getByText(/© 2026 bimba ai/i)).toBeInTheDocument();
  });

  it('invokes onNavigateToLogin when clicking Enter Platform or Get Started', async () => {
    const user = userEvent.setup();
    const onNavigateToLogin = vi.fn();

    render(<LandingPage onNavigateToLogin={onNavigateToLogin} user={null} />);
    await user.click(screen.getByRole('button', { name: /enter platform/i }));
    await user.click(screen.getByRole('button', { name: /get started/i }));

    expect(onNavigateToLogin).toHaveBeenCalledTimes(2);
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
    await user.click(screen.getByRole('button', { name: /enter platform/i }));

    expect(onNavigateToDashboard).toHaveBeenCalledTimes(1);
  });
});
