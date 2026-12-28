import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SkillAnalysisPage from '../SkillAnalysisPage';
import PlacementProgressPage from '../PlacementProgressPage';
import { dashboardApi, skillAnalysisApi } from '../../services/careerApi';

vi.mock('../../services/careerApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    dashboardApi: {
      ...actual.dashboardApi,
      getPlacementProgress: vi.fn(),
    },
    skillAnalysisApi: {
      ...actual.skillAnalysisApi,
      getAnalysis: vi.fn(),
      recommendSkill: vi.fn(),
      updateProgress: vi.fn(),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('SkillAnalysisPage', () => {
  it('displays existing/missing skills, updates progress, and opens learning roadmap', async () => {
    const user = userEvent.setup();
    skillAnalysisApi.getAnalysis.mockResolvedValue({
      target_role: 'Backend Developer',
      available_roles: ['Backend Developer'],
      has_resume: true,
      resume_title: 'Main Resume',
      resume_version: 'v1.2',
      jobs_analyzed: 2,
      existing_skills: ['Python', 'SQL'],
      partial_skills: [],
      missing_skills: [
        { skill: 'Docker', demand_count: 2, priority: 'high', status: 'not_started', category: 'missing' },
      ],
      recommended_skills: ['Docker'],
      coverage_percentage: 50,
      completed_learning_count: 0,
      in_progress_learning_count: 0,
      disclaimer: 'Based on real MongoDB records.',
    });
    skillAnalysisApi.updateProgress.mockResolvedValue({ skill: 'Docker', status: 'in_progress' });
    skillAnalysisApi.recommendSkill.mockResolvedValue({
      skill: 'Docker',
      target_role: 'Backend Developer',
      meaning: 'Containerization platform.',
      why_important: 'Ensures consistent deployments.',
      learn_first: ['Images', 'Containers'],
      roadmap: ['Install Docker', 'Build Dockerfile'],
      project_idea: 'Containerize a FastAPI app.',
      source: 'ai',
      provider: 'gemini',
      disclaimer: 'Learning this skill strengthens readiness but does not guarantee job selection.',
    });

    render(<SkillAnalysisPage onNavigate={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('Docker')).toBeInTheDocument());
    expect(screen.getByText('Python')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/learning status for docker/i), 'in_progress');
    await waitFor(() =>
      expect(skillAnalysisApi.updateProgress).toHaveBeenCalledWith('Docker', 'in_progress')
    );

    await user.click(screen.getByRole('button', { name: /roadmap/i }));
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: /learning roadmap for docker/i })).toBeInTheDocument()
    );
    expect(screen.getByText('Containerize a FastAPI app.')).toBeInTheDocument();
  });
});

describe('PlacementProgressPage', () => {
  it('hides congratulations banner when selection is not verified', async () => {
    dashboardApi.getPlacementProgress.mockResolvedValue({
      resume_completion: true,
      resume_count: 1,
      latest_resume_version: 'v1.0',
      latest_ats_score: 78,
      skills_count: 6,
      skills_completed_learning: 1,
      jobs_matched: 4,
      internships_matched: 2,
      applications_submitted: 2,
      interviews_attended: 0,
      is_verified_selected: false,
      selection_status: 'Active',
      verified_offer: null,
      timeline: [
        { key: 'resume', label: 'Resume Built & Saved', status: 'completed', detail: 'Saved' },
      ],
    });

    render(<PlacementProgressPage onNavigate={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('Your Career Journey')).toBeInTheDocument());
    expect(screen.queryByText(/congratulations! you have been selected/i)).not.toBeInTheDocument();
    expect(screen.getByText('78/100')).toBeInTheDocument();
  });

  it('shows verified congratulations banner when official offer exists', async () => {
    dashboardApi.getPlacementProgress.mockResolvedValue({
      resume_completion: true,
      resume_count: 1,
      latest_resume_version: 'v1.0',
      latest_ats_score: 84,
      skills_count: 8,
      skills_completed_learning: 2,
      jobs_matched: 5,
      internships_matched: 3,
      applications_submitted: 3,
      interviews_attended: 1,
      is_verified_selected: true,
      selection_status: 'Selected',
      verified_offer: {
        company_name: 'Acme Corp',
        role: 'Backend Engineer',
        package_display: '6 LPA',
        offer_status: 'Selected',
        confirmed_at: '2026-12-27T10:00:00+00:00',
      },
      timeline: [],
    });

    render(<PlacementProgressPage onNavigate={vi.fn()} />);

    await waitFor(() =>
      expect(screen.getByText('Congratulations! You have been selected.')).toBeInTheDocument()
    );
    expect(screen.getByText(/Acme Corp/)).toBeInTheDocument();
  });
});
