import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  Briefcase,
  Target,
  Code2,
  FileWarning,
  Sparkles,
} from 'lucide-react';
import { resumeApi } from '../../services/resumeApi';

export default function ATSDiagnosticsPanel({ resumeRecord, onBackToEditor, onBackToList, onScoreUpdated }) {
  const [loading, setLoading] = useState(true);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [error, setError] = useState('');
  const [pipelineData, setPipelineData] = useState(null);
  const [targetRole, setTargetRole] = useState(resumeRecord.target_role || '');
  const [jobDescription, setJobDescription] = useState('');

  const loadPipeline = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await resumeApi.getPipeline(resumeRecord.id);
      setPipelineData(res);
    } catch (err) {
      setError(err.message || 'Failed to load ATS & pipeline diagnostics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPipeline();
  }, [resumeRecord.id]);

  const handleReanalyze = async (e) => {
    if (e) e.preventDefault();
    setReanalyzing(true);
    setError('');
    try {
      const atsRes = await resumeApi.runAtsAnalysis(resumeRecord.id, {
        target_role: targetRole.trim() || null,
        job_description: jobDescription.trim() || null,
      });
      const updatedPipeline = await resumeApi.getPipeline(resumeRecord.id);
      setPipelineData(updatedPipeline);
      if (onScoreUpdated && typeof atsRes?.overall_score === 'number') {
        onScoreUpdated(resumeRecord.id, atsRes.overall_score);
      }
    } catch (err) {
      setError(err.message || 'Re-analysis failed.');
    } finally {
      setReanalyzing(false);
    }
  };

  const ats = pipelineData?.ats_analysis;
  const skillGap = pipelineData?.skill_gap;
  const matchedJobs = pipelineData?.matched_jobs || [];

  const breakdownRows = ats
    ? (ats.category_details && ats.category_details.length > 0
        ? ats.category_details.map((cd) => ({
            key: cd.key,
            label: cd.label,
            score: cd.score,
            max: cd.max_score,
            lost: cd.reasons_for_lost_points || [],
            tips: cd.how_to_improve || [],
          }))
        : [
            { key: 'resume_structure', label: 'Resume Structure', score: ats.breakdown?.resume_structure ?? ats.breakdown?.completeness ?? 0, max: 20, lost: [], tips: [] },
            { key: 'relevant_skills', label: 'Relevant Skills', score: ats.breakdown?.relevant_skills ?? ats.breakdown?.skills_depth ?? 0, max: 20, lost: [], tips: [] },
            { key: 'keyword_coverage', label: 'Keyword Coverage', score: ats.breakdown?.keyword_coverage ?? ats.breakdown?.keyword_match ?? 0, max: 20, lost: [], tips: [] },
            { key: 'content_quality', label: 'Content Quality', score: ats.breakdown?.content_quality ?? 0, max: 15, lost: [], tips: [] },
            { key: 'experience_project_quality', label: 'Experience / Project Presentation', score: ats.breakdown?.experience_project_quality ?? ats.breakdown?.impact_metrics ?? 0, max: 15, lost: [], tips: [] },
            { key: 'formatting_compatibility', label: 'Formatting Compatibility', score: ats.breakdown?.formatting_compatibility ?? ats.breakdown?.formatting ?? 0, max: 10, lost: [], tips: [] },
          ])
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToList}
            className="p-2 rounded-xl bg-[#181818] border border-[#292929] text-[#A1A1A1] hover:text-white cursor-pointer"
            title="Back to My Resumes"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C34B]">
              PYTHON ATS ENGINE & PIPELINE ANALYTICS
            </span>
            <h2 className="text-lg font-bold text-white">{resumeRecord.title}</h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToEditor}
            className="px-4 py-2 rounded-xl bg-[#181818] hover:bg-[#222222] border border-[#292929] text-xs font-semibold text-white cursor-pointer"
          >
            Edit Resume
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadPipeline}
            className="px-3 py-1 rounded-lg bg-[#2A1818] text-white text-xs cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Re-Analyze Form */}
      <form onSubmit={handleReanalyze} className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[#E5C34B]" />
            <h3 className="text-sm font-bold text-white">Target Role / Job Description Matcher</h3>
          </div>
          <button
            type="submit"
            disabled={reanalyzing}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] hover:from-[#F0D77A] hover:to-[#D9B43F] text-black font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {reanalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{reanalyzing ? 'Analyzing...' : 'Re-Analyze Resume'}</span>
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">Target Role</label>
            <input
              type="text"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g. Associate AI Engineer"
              className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[10px] font-mono uppercase text-[#A1A1A1] mb-1">
              Optional Job Description (For exact keyword gap scoring)
            </label>
            <textarea
              rows={2}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste a real job description here to compare exact keyword overlap..."
              className="w-full bg-[#0B0B0B] border border-[#292929] focus:border-[#E5C34B] rounded-xl px-3.5 py-2 text-xs text-white outline-none resize-y"
            />
          </div>
        </div>
      </form>

      {loading ? (
        <div className="bg-[#121212] rounded-2xl border border-[#292929] p-12 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#E5C34B] mx-auto" />
          <p className="text-xs text-[#A1A1A1] font-mono">Running Python ATS & MongoDB diagnostics...</p>
        </div>
      ) : !ats ? (
        <div className="bg-[#121212] rounded-2xl border border-[#292929] p-10 text-center space-y-3">
          <Award className="w-8 h-8 text-[#E5C34B] mx-auto" />
          <p className="text-sm font-semibold text-white">No ATS analysis recorded for this resume yet.</p>
          <button
            type="button"
            onClick={handleReanalyze}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D9B43F] to-[#C49E2D] text-black font-bold text-xs uppercase cursor-pointer"
          >
            Run Python ATS Analysis Now
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Score Overview + 5 Breakdown Bars */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-[#121212] rounded-2xl border border-[#292929] p-6 flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1A1]">
                  CALCULATED ATS SCORE
                </span>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-5xl font-extrabold text-[#E5C34B]">{ats.overall_score}</span>
                  <span className="text-lg text-[#A1A1A1] font-mono">/ 100</span>
                </div>
                <p className="text-xs text-[#A1A1A1] mt-2">
                  Profile: <strong className="text-white">{ats.target_role_used || 'General ATS Readiness'}</strong>
                </p>
                {ats.fresher_evaluated && (
                  <span className="mt-2 inline-block text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                    Student / Fresher Fair Criteria Applied
                  </span>
                )}
              </div>
              <div className="mt-5 pt-4 border-t border-[#292929] grid grid-cols-2 gap-2 text-[11px] font-mono text-[#A1A1A1]">
                <div>Words: <strong className="text-white">{ats.metrics?.word_count ?? 0}</strong></div>
                <div>Bullets: <strong className="text-white">{ats.metrics?.bullet_count ?? 0}</strong></div>
                <div>Action Verbs: <strong className="text-white">{ats.metrics?.action_verb_bullets ?? 0}</strong></div>
                <div>Quantified: <strong className="text-white">{ats.metrics?.quantified_bullets ?? 0}</strong></div>
              </div>
            </div>

            <div className="lg:col-span-8 bg-[#121212] rounded-2xl border border-[#292929] p-6 space-y-3.5">
              <h3 className="text-sm font-bold text-white mb-1">6-Category Transparent Score Breakdown</h3>
              {breakdownRows.map((row) => {
                const pct = Math.round((row.score / row.max) * 100);
                return (
                  <div key={row.label} className="space-y-1.5 pb-2 border-b border-[#1E1E1E] last:border-b-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-neutral-200 font-semibold">{row.label}</span>
                      <span className="font-mono text-[#E5C34B] font-bold">
                        {row.score} / {row.max} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#181818] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#D9B43F] to-[#F0D77A] rounded-full transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {row.lost?.length > 0 && (
                      <div className="text-[11px] text-amber-300/90 space-y-0.5 pt-0.5">
                        {row.lost.map((reason, rIdx) => (
                          <p key={rIdx}>• {reason}</p>
                        ))}
                      </div>
                    )}
                    {row.tips?.length > 0 && (
                      <p className="text-[11px] text-[#A1A1A1]">
                        Fix: {row.tips[0]}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Keyword Matching & Skills Context */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#E5C34B]" />
                <span>Keyword Matching</span>
              </h3>
              <div>
                <p className="text-[11px] font-mono text-emerald-400 uppercase mb-2">
                  Matched Keywords ({ats.matched_keywords?.length || 0})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ats.matched_keywords?.length > 0 ? (
                    ats.matched_keywords.map((kw) => (
                      <span key={kw} className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                        {kw}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[#666666]">None detected yet.</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-[11px] font-mono text-amber-300 uppercase mb-2">
                  Missing Target Keywords ({ats.missing_keywords?.length || 0})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ats.missing_keywords?.length > 0 ? (
                    ats.missing_keywords.map((kw) => (
                      <span key={kw} className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300">
                        {kw}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[#666666]">No missing target keywords flagged.</span>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Code2 className="w-4 h-4 text-[#E5C34B]" />
                <span>Skills Context Analysis</span>
              </h3>
              <div>
                <p className="text-[11px] font-mono text-emerald-400 uppercase mb-1.5">
                  Verified in Experience / Projects ({ats.skills_analysis?.verified_in_context?.length || 0})
                </p>
                <p className="text-xs text-neutral-300">
                  {ats.skills_analysis?.verified_in_context?.length > 0
                    ? ats.skills_analysis.verified_in_context.join(', ')
                    : 'None of your listed skills appear in Experience/Project narratives yet.'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-mono text-amber-300 uppercase mb-1.5">
                  Listed Only — Add Project Evidence ({ats.skills_analysis?.listed_only?.length || 0})
                </p>
                <p className="text-xs text-neutral-400">
                  {ats.skills_analysis?.listed_only?.length > 0
                    ? ats.skills_analysis.listed_only.join(', ')
                    : 'All listed skills are backed by project/experience context.'}
                </p>
              </div>
            </div>
          </div>

          {/* Formatting Issues & Actionable Suggestions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileWarning className="w-4 h-4 text-[#E5C34B]" />
                <span>Formatting & Parseability Audit</span>
              </h3>
              {ats.formatting_issues?.length > 0 ? (
                <div className="space-y-2.5">
                  {ats.formatting_issues.map((fi, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-[#0B0B0B] border border-[#292929] text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">{fi.issue}</span>
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30">
                          {fi.severity}
                        </span>
                      </div>
                      <p className="text-[#A1A1A1]">{fi.recommendation}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> No formatting issues detected.
                </p>
              )}
            </div>

            <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#E5C34B]" />
                <span>Actionable Improvement Suggestions</span>
              </h3>
              {ats.improvement_suggestions?.length > 0 ? (
                <div className="space-y-2.5">
                  {ats.improvement_suggestions.map((sug, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-[#0B0B0B] border border-[#292929] text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] uppercase text-[#E5C34B]">{sug.section}</span>
                        <span className="text-[10px] font-mono uppercase text-[#A1A1A1]">{sug.priority} priority</span>
                      </div>
                      <p className="font-semibold text-white">{sug.issue}</p>
                      <p className="text-[#A1A1A1]">{sug.action}</p>
                      <button
                        type="button"
                        onClick={onBackToEditor}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E5C34B] hover:underline pt-0.5 cursor-pointer"
                      >
                        <span>Fix in AI Editor →</span>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> All core ATS criteria passed!
                </p>
              )}
            </div>
          </div>

          {/* Skill Gap & Real MongoDB Job Matching */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">Skill Gap Pipeline Result</h3>
              <p className="text-xs text-[#A1A1A1]">{skillGap?.note}</p>
              {skillGap?.target_skills?.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-mono text-[#E5C34B]">
                    Coverage: {skillGap.coverage_percentage}%
                  </div>
                  {skillGap.missing_skills?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {skillGap.missing_skills.map((ms) => (
                        <span key={ms} className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#181818] border border-amber-500/30 text-amber-300">
                          Gap: {ms}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="bg-[#121212] rounded-2xl border border-[#292929] p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#E5C34B]" />
                <span>Matched MongoDB Job Postings</span>
              </h3>
              {matchedJobs.length === 0 ? (
                <p className="text-xs text-[#A1A1A1]">
                  No active job documents exist in the MongoDB `jobs` collection yet. Matches will appear automatically once job postings are added.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {matchedJobs.map((job) => (
                    <div key={job.job_id} className="p-3 rounded-xl bg-[#0B0B0B] border border-[#292929] text-xs">
                      <div className="flex items-center justify-between">
                        <strong className="text-white">{job.title}</strong>
                        <span className="font-mono font-bold text-[#E5C34B]">{job.match_percentage}% Match</span>
                      </div>
                      <p className="text-[11px] text-[#A1A1A1]">{job.company_name} {job.location ? `• ${job.location}` : ''}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
