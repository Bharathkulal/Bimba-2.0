import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  FileText,
  BriefcaseBusiness,
  GraduationCap,
  Code2,
  Loader2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  PartyPopper,
  Circle,
} from 'lucide-react';
import { dashboardApi } from '../services/careerApi';

export default function PlacementProgressPage({ onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadProgress = async () => {
    setLoading(true);
    setError('');
    try {
      setData(await dashboardApi.getPlacementProgress());
    } catch (err) {
      setError(err?.message || 'Unable to load placement progress.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProgress();
  }, []);

  if (loading) {
    return (
      <div className="py-20 text-center space-y-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
        <p className="text-xs font-mono text-[#A0A0A0]">Loading verified placement progress...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-[#191919] rounded-2xl border border-red-500/40 p-6 sm:p-8 text-center space-y-4">
        <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
        <p className="text-xs text-[#A0A0A0]">{error}</p>
        <button
          type="button"
          onClick={loadProgress}
          className="px-4 py-2.5 rounded-xl bg-[#151515] border border-[#292929] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#D6B46A]" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const offer = data?.verified_offer;
  const timeline = data?.timeline || [];

  const stats = [
    { label: 'Resume Status', value: data?.resume_completion ? data.latest_resume_version || 'Saved' : 'Not uploaded', icon: FileText },
    { label: 'Latest ATS Score', value: data?.latest_ats_score != null ? `${data.latest_ats_score}/100` : '—', icon: Award },
    { label: 'Skills Tracked', value: String(data?.skills_count ?? 0), icon: Code2 },
    { label: 'Gap Skills Done', value: String(data?.skills_completed_learning ?? 0), icon: CheckCircle2 },
    { label: 'Jobs Matched', value: String(data?.jobs_matched ?? 0), icon: BriefcaseBusiness },
    { label: 'Internships Matched', value: String(data?.internships_matched ?? 0), icon: GraduationCap },
    { label: 'Applications Sent', value: String(data?.applications_submitted ?? 0), icon: Clock },
    { label: 'Interviews', value: String(data?.interviews_attended ?? 0), icon: Award },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-[#151515] border border-[#262626] p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-widest text-[#D6B46A]">
            Placement Progress
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Your Career Journey
          </h1>
          <p className="text-xs sm:text-sm text-[#A0A0A0] mt-1">
            Verified milestones powered directly by your resumes, applications, and official placement records.
          </p>
        </div>

        <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0E0E0E] border border-[#D6B46A]/40 text-xs font-mono font-bold text-[#D6B46A] self-start sm:self-auto shrink-0">
          Status: {data?.selection_status || 'Getting Started'}
        </span>
      </div>

      {/* Verified Selection Banner — ONLY when confirmed by authorized placement officer */}
      {data?.is_verified_selected && offer && (
        <div className="rounded-2xl bg-gradient-to-r from-[#231E12] via-[#1B1810] to-[#141414] border border-[#D6B46A] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#D6B46A] text-black flex items-center justify-center shrink-0">
              <PartyPopper className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                Congratulations! You have been selected.
              </h2>
              <p className="text-xs sm:text-sm text-[#E8D8AE] mt-1">
                Verified offer from <strong>{offer.company_name}</strong>
                {offer.role ? ` • ${offer.role}` : ''}
                {offer.package_display ? ` • ${offer.package_display}` : ''}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono px-3 py-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0 self-start sm:self-auto">
            Verified by Placement Cell
          </span>
        </div>
      )}

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {stats.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="p-4 rounded-2xl bg-[#151515] border border-[#262626] space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[#A0A0A0]">{item.label}</span>
                <Icon className="w-4 h-4 text-[#D6B46A] shrink-0" />
              </div>
              <div className="text-xl sm:text-2xl font-bold text-white tabular-nums">
                {item.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Career Timeline */}
      <div className="rounded-2xl bg-[#151515] border border-[#262626] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-white">Career Progress Timeline</h2>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('/student/opportunities')}
            className="text-xs font-semibold text-[#D6B46A] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Explore Opportunities</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <ol className="space-y-4">
          {timeline.map((step, idx) => {
            const done = step.status === 'completed';
            const inProg = step.status === 'in_progress';
            return (
              <li key={step.key} className="flex items-start gap-3.5">
                <div className="flex flex-col items-center shrink-0">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center border ${
                      done
                        ? 'bg-[#D6B46A] border-[#D6B46A] text-black'
                        : inProg
                        ? 'bg-[#26231C] border-[#D6B46A] text-[#D6B46A]'
                        : 'bg-[#101010] border-[#303030] text-[#666666]'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : inProg ? (
                      <Clock className="w-3.5 h-3.5" />
                    ) : (
                      <Circle className="w-3 h-3" />
                    )}
                  </div>
                  {idx < timeline.length - 1 && (
                    <div
                      className={`w-px h-7 mt-1 ${done ? 'bg-[#D6B46A]/60' : 'bg-[#2A2A2A]'}`}
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1 pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{step.label}</span>
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full ${
                        done
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                          : inProg
                          ? 'bg-[#26231C] text-[#D6B46A] border border-[#D6B46A]/35'
                          : 'bg-[#111111] text-[#888888] border border-[#262626]'
                      }`}
                    >
                      {done ? 'Completed' : inProg ? 'In Progress' : 'Pending'}
                    </span>
                  </div>
                  <p className="text-xs text-[#A0A0A0] mt-1">{step.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
