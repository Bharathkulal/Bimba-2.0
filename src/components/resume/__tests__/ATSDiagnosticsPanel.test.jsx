import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ATSDiagnosticsPanel from '../ATSDiagnosticsPanel';
import { saveSession } from '../../../config/authConfig';

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe('ATSDiagnosticsPanel (Resume Editor / ATS flow)', () => {
  it('loads pipeline diagnostics and triggers re-analysis with score callback', async () => {
    saveSession({ authenticated: true, token: 'resume-jwt', user: { id: 'u1' } }, true);
    const onScoreUpdated = vi.fn();

    const pipelinePayload = {
      ats_analysis: {
        overall_score: 78,
        summary: 'Strong Python and FastAPI foundation.',
        category_details: [
          {
            key: 'relevant_skills',
            label: 'Relevant Skills',
            score: 16,
            max_score: 20,
            reasons_for_lost_points: ['Missing Docker keyword'],
            how_to_improve: ['Add Docker experience in Projects'],
          },
        ],
        issues: [],
        strengths: ['Clear project impact'],
      },
      skill_gap: { missing_skills: ['Docker'], matched_skills: ['Python', 'FastAPI'] },
      matched_jobs: [],
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockJsonResponse(pipelinePayload))
      .mockResolvedValueOnce(mockJsonResponse({ overall_score: 86 }))
      .mockResolvedValueOnce(
        mockJsonResponse({
          ...pipelinePayload,
          ats_analysis: { ...pipelinePayload.ats_analysis, overall_score: 86 },
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ATSDiagnosticsPanel
        resumeRecord={{ id: 'res-1', title: 'Backend CV', target_role: 'Backend Engineer' }}
        onBackToEditor={vi.fn()}
        onBackToList={vi.fn()}
        onScoreUpdated={onScoreUpdated}
      />
    );

    expect(await screen.findByText('Relevant Skills')).toBeInTheDocument();
    expect(screen.getAllByText(/78/).length).toBeGreaterThan(0);

    const user = userEvent.setup();
    const reanalyzeBtn = screen.getByRole('button', { name: /re-analyze|run.*analysis|analyze/i });
    await user.click(reanalyzeBtn);

    await waitFor(() => expect(onScoreUpdated).toHaveBeenCalledWith('res-1', 86));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shows API error cleanly when pipeline load fails', async () => {
    saveSession({ authenticated: true, token: 'resume-jwt', user: { id: 'u1' } }, true);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(mockJsonResponse({ detail: 'Resume not found' }, 404))
    );

    render(
      <ATSDiagnosticsPanel
        resumeRecord={{ id: 'missing-id', title: 'Missing CV' }}
        onBackToEditor={vi.fn()}
        onBackToList={vi.fn()}
      />
    );

    expect(await screen.findByText(/resume not found/i)).toBeInTheDocument();
  });
});
