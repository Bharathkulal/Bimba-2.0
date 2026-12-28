import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Code2,
  Sparkles,
  Target,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  RefreshCw,
  BookOpen,
  X,
  ArrowRight,
  Compass,
} from 'lucide-react';
import { skillAnalysisApi } from '../services/careerApi';

const PRIORITY_STYLES = {
  high: 'bg-red-500/15 text-red-300 border-red-500/40',
  medium: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  low: 'bg-[#1D1D1D] text-[#C4C4C4] border-[#333333]',
};

const STATUS_OPTIONS = [
  { id: 'not_started', label: 'Not Started' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
];

export default function SkillAnalysisPage({ onNavigate }) {
  const [data, setData] = useState(null);
  const [targetRole, setTargetRole] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingSkill, setUpdatingSkill] = useState('');

  const [recModal, setRecModal] = useState(null); // { skill, loading, error, result }

  const loadAnalysis = useCallback(async (roleOverride) => {
    setLoading(true);
    setError('');
    try {
      const roleArg = roleOverride !== undefined ? roleOverride : targetRole;
      const res = await skillAnalysisApi.getAnalysis(roleArg);
      setData(res);
      if (roleOverride === undefined && !targetRole && res?.target_role) {
        setTargetRole(res.target_role);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load skill gap analysis.');
    } finally {
      setLoading(false);
    }
  }, [targetRole]);

  useEffect(() => {
    loadAnalysis('');
  }, []);

  const handleRoleChange = (nextRole) => {
    setTargetRole(nextRole);
    loadAnalysis(nextRole);
  };

  const handleProgressChange = async (skill, nextStatus) => {
    setUpdatingSkill(skill);
    try {
      await skillAnalysisApi.updateProgress(skill, nextStatus);
      await loadAnalysis(targetRole);
    } catch {
      // keep current state unchanged
    } finally {
      setUpdatingSkill('');
    }
  };

  const openRecommendation = async (skill) => {
    setRecModal({ skill, loading: true, error: '', result: null });
    try {
      const result = await skillAnalysisApi.recommendSkill({
        skill,
        targetRole: data?.target_role || targetRole,
      });
      setRecModal({ skill, loading: false, error: '', result });
    } catch (err) {
      setRecModal({
        skill,
        loading: false,
        error: err?.message || 'Could not generate learning roadmap.',
        result: null,
      });
    }
  };

  if (loading && !data) {
    return (
      <div className="py-20 text-center space-y-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
        <p className="text-xs font-mono text-[#A0A0A0]">Analyzing skills against real job requirements...</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-[#191919] rounded-2xl border border-red-500/40 p-6 sm:p-8 text-center space-y-4">
        <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
        <div className="space-y-1">
          <h1 className="text-base font-bold text-white">Skill Analysis Unavailable</h1>
          <p className="text-xs text-[#A0A0A0] max-w-md mx-auto">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => loadAnalysis(targetRole)}
          className="px-4 py-2.5 rounded-xl bg-[#151515] border border-[#292929] hover:border-[#D6B46A]/40 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#D6B46A]" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const existing = data?.existing_skills || [];
  const partial = data?.partial_skills || [];
  const missing = data?.missing_skills || [];
  const roles = data?.available_roles || [];

  const renderSkillCard = (item) => (
    <div
      key={item.skill}
      className="p-4 rounded-xl bg-[#111111] border border-[#262626] hover:border-[#D6B46A]/40 transition flex flex-col justify-between gap-3"
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <span className="text-sm font-bold text-white break-words">{item.skill}</span>
          <span
            className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border shrink-0 ${
              PRIORITY_STYLES[item.priority] || PRIORITY_STYLES.medium
            }`}
          >
            {item.priority}
          </span>
        </div>
        <p className="text-[11px] text-[#A0A0A0]">
          Referenced in {item.demand_count} matching listing{item.demand_count === 1 ? '' : 's'}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#222222]">
        <select
          value={item.status}
          disabled={updatingSkill === item.skill}
          onChange={(e) => handleProgressChange(item.skill, e.target.value)}
          aria-label={`Learning status for ${item.skill}`}
          className="bg-[#1A1A1A] border border-[#303030] rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-[#D6B46A]"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => openRecommendation(item.skill)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#26231C] hover:bg-[#332E22] border border-[#D6B46A]/40 text-[#D6B46A] text-[11px] font-semibold cursor-pointer"
        >
          <Sparkles className="w-3 h-3" />
          <span>Roadmap</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-[#151515] border border-[#262626] p-5 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-mono uppercase tracking-widest text-[#D6B46A] inline-flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" /> AI Skill Gap Analysis
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Close Your Skill Gaps
            </h1>
            <p className="text-xs sm:text-sm text-[#A0A0A0]">
              Compare your saved resume skills against real opportunities in Bimba AI and track learning progress.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadAnalysis(targetRole)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B1B1B] border border-[#2C2C2C] hover:border-[#D6B46A]/40 text-xs font-semibold text-white cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D6B46A] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Target role selector */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-[#242424]">
          <label htmlFor="target-role-select" className="text-xs font-mono text-[#A0A0A0] shrink-0">
            Target Role:
          </label>
          {roles.length > 0 ? (
            <select
              id="target-role-select"
              value={targetRole}
              onChange={(e) => handleRoleChange(e.target.value)}
              className="flex-1 sm:max-w-md bg-[#0E0E0E] border border-[#2C2C2C] rounded-xl px-3 py-2 text-xs sm:text-sm text-white focus:outline-none focus:border-[#D6B46A]"
            >
              <option value="">All Active Opportunities</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-[#9A9A9A]">
              No synced job listings yet — visit Opportunities to sync live roles.
            </span>
          )}
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('/student/opportunities')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D6B46A] hover:underline cursor-pointer sm:ml-auto"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Browse Opportunities</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-[#151515] border border-[#262626]">
          <span className="text-[11px] font-mono text-[#A0A0A0]">Existing Skills</span>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">{existing.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[#151515] border border-[#262626]">
          <span className="text-[11px] font-mono text-[#A0A0A0]">Missing Skills</span>
          <div className="text-2xl font-bold text-[#D6B46A] mt-1 tabular-nums">{missing.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[#151515] border border-[#262626]">
          <span className="text-[11px] font-mono text-[#A0A0A0]">Role Coverage</span>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">
            {data?.coverage_percentage != null ? `${data.coverage_percentage}%` : '—'}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-[#151515] border border-[#262626]">
          <span className="text-[11px] font-mono text-[#A0A0A0]">Learning Done</span>
          <div className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {data?.completed_learning_count || 0}
          </div>
        </div>
      </div>

      {!data?.has_resume && (
        <div className="rounded-2xl bg-[#1A1710] border border-[#D6B46A]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#E8D8AE]">
            Upload or build your resume so skill comparisons reflect your complete verified skill profile.
          </p>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('/resume')}
            className="px-4 py-2 rounded-xl bg-[#D6B46A] text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <span>Go to Resume</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Existing Skills */}
      <div className="rounded-2xl bg-[#151515] border border-[#262626] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white inline-flex items-center gap-2">
            <Code2 className="w-4 h-4 text-[#D6B46A]" />
            <span>Your Current Skills ({existing.length})</span>
          </h2>
          {data?.resume_version && (
            <span className="text-[11px] font-mono text-[#A0A0A0]">
              Source: {data.resume_title} ({data.resume_version})
            </span>
          )}
        </div>
        {existing.length === 0 ? (
          <p className="text-xs text-[#9A9A9A]">
            No skills detected yet. Add skills in your Profile or upload a Resume.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {existing.map((sk) => (
              <span
                key={sk}
                className="text-xs font-mono px-2.5 py-1 rounded-lg bg-[#0E0E0E] border border-[#2C2C2C] text-white"
              >
                {sk}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Missing Skills */}
      <div className="rounded-2xl bg-[#151515] border border-[#262626] p-5 space-y-4">
        <h2 className="text-sm font-bold text-white inline-flex items-center gap-2">
          <Target className="w-4 h-4 text-[#D6B46A]" />
          <span>Missing Skills to Prioritize ({missing.length})</span>
        </h2>
        {missing.length === 0 ? (
          <p className="text-xs text-[#9A9A9A]">
            {data?.jobs_analyzed
              ? 'No missing skills detected against the currently analyzed job listings.'
              : 'No job listings found in database yet. Sync opportunities on the Jobs page first.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {missing.map(renderSkillCard)}
          </div>
        )}
      </div>

      {/* Partially Matching Skills */}
      {partial.length > 0 && (
        <div className="rounded-2xl bg-[#151515] border border-[#262626] p-5 space-y-4">
          <h2 className="text-sm font-bold text-white inline-flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-300" />
            <span>Partially Matching Skills ({partial.length})</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {partial.map(renderSkillCard)}
          </div>
        </div>
      )}

      <p className="text-[11px] font-mono text-[#777777] text-center">
        {data?.disclaimer ||
          'Skill comparisons are based on real MongoDB records. Learning a skill improves readiness and does not guarantee selection.'}
      </p>

      {/* AI Roadmap Modal */}
      <AnimatePresence>
        {recModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRecModal(null)}
              className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`Learning roadmap for ${recModal.skill}`}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              className="relative z-10 w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-[#151515] border border-[#D6B46A]/40 p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#D6B46A] inline-flex items-center gap-1">
                    <BookOpen className="w-3 h-3" /> Learning Roadmap
                  </span>
                  <h3 className="text-lg font-bold text-white mt-0.5">{recModal.skill}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRecModal(null)}
                  aria-label="Close roadmap"
                  className="p-1.5 rounded-lg text-[#A0A0A0] hover:text-white hover:bg-[#222222] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {recModal.loading ? (
                <div className="py-10 text-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-[#D6B46A] mx-auto" />
                  <p className="text-xs text-[#A0A0A0]">Generating practical learning roadmap...</p>
                </div>
              ) : recModal.error ? (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                  {recModal.error}
                </div>
              ) : recModal.result ? (
                <div className="space-y-4 text-xs text-[#D4D4D4] leading-relaxed">
                  <div>
                    <h4 className="font-bold text-white mb-1">What it means</h4>
                    <p>{recModal.result.meaning}</p>
                  </div>
                  <div>
                    <h4 className="font-bold text-white mb-1">Why it matters</h4>
                    <p>{recModal.result.why_important}</p>
                  </div>
                  {recModal.result.learn_first?.length > 0 && (
                    <div>
                      <h4 className="font-bold text-white mb-1">Learn first</h4>
                      <ul className="list-disc list-inside space-y-1">
                        {recModal.result.learn_first.map((x, idx) => (
                          <li key={idx}>{x}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {recModal.result.roadmap?.length > 0 && (
                    <div>
                      <h4 className="font-bold text-white mb-1">Suggested Roadmap</h4>
                      <ol className="list-decimal list-inside space-y-1">
                        {recModal.result.roadmap.map((x, idx) => (
                          <li key={idx}>{x}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                  <div className="p-3 rounded-xl bg-[#0E0E0E] border border-[#2C2C2C]">
                    <h4 className="font-bold text-[#D6B46A] mb-1 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Practical Project Idea
                    </h4>
                    <p>{recModal.result.project_idea}</p>
                  </div>
                  <p className="text-[10px] font-mono text-[#888888]">
                    {recModal.result.disclaimer}
                    {recModal.result.provider ? ` • Generated via ${recModal.result.provider}` : ''}
                  </p>
                </div>
              ) : null}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
