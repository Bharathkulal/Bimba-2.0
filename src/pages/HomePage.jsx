import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  BriefcaseBusiness,
  Code2,
  Sparkles,
  UserCheck,
  ArrowUpRight,
  Clock,
  FileText,
  Loader2,
  AlertCircle,
  RefreshCw,
  GraduationCap,
  Megaphone,
} from 'lucide-react';
import { announcementsApi, dashboardApi } from '../services/careerApi';

export default function HomePage({ user, onNavigate }) {
  const [data, setData] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const [summary, annRes] = await Promise.all([
        dashboardApi.getSummary(),
        announcementsApi.list().catch(() => null),
      ]);
      setData(summary);
      setAnnouncements(annRes?.items?.slice(0, 3) || []);
    } catch (err) {
      setError(err.message || 'Unable to load dashboard data from server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const displayName = data?.full_name || user?.name || user?.full_name || 'Candidate';

  if (loading) {
    return (
      <div className="py-20 text-center space-y-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
        <p className="text-xs font-mono text-[#A0A0A0]">Loading your career workspace...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-[#191919] rounded-2xl border border-red-500/40 p-6 sm:p-8 text-center space-y-4">
        <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
        <div className="space-y-1">
          <h2 className="text-base font-bold text-white">Dashboard Unavailable</h2>
          <p className="text-xs text-[#A0A0A0] max-w-md mx-auto">{error}</p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2.5 rounded-xl bg-[#151515] border border-[#292929] hover:border-[#D6B46A]/40 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#D6B46A]" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const profilePct = data?.profile_completion ?? 0;
  const atsScore = data?.latest_ats_score;
  const skills = data?.skill_progress?.resume_skills || [];
  const missingSkills = data?.skill_progress?.missing_skills || [];
  const recJobs = data?.recommended_jobs || [];
  const recInternships = data?.recommended_internships || [];
  const activities = data?.recent_activity || [];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ── Compact Personalized Greeting & AI Partner Quick Access ── */}
      {announcements.length > 0 && (
        <div className="rounded-2xl bg-[#151515] border border-[#D6B46A]/40 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-widest text-[#D6B46A] inline-flex items-center gap-1.5">
              <Megaphone className="w-3.5 h-3.5" /> Latest Placement Announcements
            </span>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate('/announcements')}
              className="text-xs font-semibold text-[#D6B46A] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {announcements.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onNavigate && onNavigate('/announcements')}
                className="text-left p-3 rounded-xl bg-[#101010] border border-[#262626] hover:border-[#D6B46A]/50 transition cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                      a.priority === 'Urgent'
                        ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                        : a.priority === 'Important'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-[#1E1E1E] text-[#C4C4C4]'
                    }`}
                  >
                    {a.priority}
                  </span>
                  {!a.is_read && (
                    <span className="text-[10px] text-[#D6B46A] font-semibold">Unread</span>
                  )}
                </div>
                <div className="text-xs font-bold text-white mt-1.5 truncate">{a.title}</div>
                <div className="text-[11px] text-[#9A9A9A] truncate mt-0.5">{a.category}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="rounded-2xl bg-[#151515] border border-[#262626] p-5 sm:p-7 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[11px] font-mono uppercase tracking-widest text-[#D6B46A]">
              CAREER OVERVIEW
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
              Welcome back, {displayName}
            </h1>
            <p className="text-xs sm:text-sm text-[#A0A0A0] mt-1">
              {data?.headline
                ? data.headline
                : 'Build your resume, check your ATS score, and talk with your AI Career Partner.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate && onNavigate('/ai-assistant')}
            className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            <span>Ask AI Assistant</span>
          </button>
        </div>

        {/* 2 Compact Core Metrics */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('/profile')}
            className="p-4 rounded-xl bg-[#191919] border border-[#262626] hover:border-[#D6B46A]/40 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[#A0A0A0] mb-1.5">
              <span className="text-[10px] font-mono uppercase">Profile Completion</span>
              <UserCheck className="w-4 h-4 text-[#D6B46A]" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">{profilePct}%</div>
            <div className="w-full h-1.5 rounded-full bg-[#0B0B0B] mt-2 overflow-hidden">
              <div
                className="h-full bg-[#D6B46A] rounded-full transition-all duration-500"
                style={{ width: `${profilePct}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate && onNavigate('/resume')}
            className="p-4 rounded-xl bg-[#191919] border border-[#262626] hover:border-[#D6B46A]/40 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[#A0A0A0] mb-1.5">
              <span className="text-[10px] font-mono uppercase">Resume ATS Score</span>
              <Award className="w-4 h-4 text-[#D6B46A]" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">
              {typeof atsScore === 'number' ? `${atsScore}/100` : '-- / 100'}
            </div>
            <p className="text-[11px] text-[#A0A0A0] mt-1 truncate">
              {data?.default_resume_title || 'No resume uploaded yet'}
            </p>
          </button>
        </div>

        {/* Real Career Journey Statistics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-[#242424]">
          {[
            { label: 'Jobs Matched', value: data?.total_jobs_matched ?? 0, route: '/student/opportunities' },
            { label: 'Internships', value: data?.total_internships_matched ?? 0, route: '/student/opportunities' },
            { label: 'Saved', value: data?.saved_jobs_count ?? 0, route: '/student/opportunities' },
            { label: 'Applications', value: data?.applications_count ?? 0, route: '/student/applications' },
            { label: 'Interviews', value: data?.interviews_count ?? 0, route: '/student/placement' },
            {
              label: 'Selection',
              value:
                data?.selection_status === 'selected'
                  ? 'Selected'
                  : data?.selection_status === 'in_progress'
                  ? 'In Progress'
                  : 'Getting Started',
              route: '/student/placement',
            },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={() => onNavigate && onNavigate(stat.route)}
              className="p-3 rounded-xl bg-[#111111] border border-[#242424] hover:border-[#D6B46A]/40 text-left transition cursor-pointer"
            >
              <div className="text-[10px] font-mono uppercase text-[#9A9A9A] truncate">{stat.label}</div>
              <div className="text-sm sm:text-base font-bold text-white mt-0.5 tabular-nums truncate">
                {stat.value}
              </div>
            </button>
          ))}
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-2 pt-1">
          {[
            { label: 'Upload Resume', route: '/resume' },
            { label: 'Edit Resume', route: '/resume' },
            { label: 'Find Jobs', route: '/student/opportunities' },
            { label: 'Find Internships', route: '/student/opportunities' },
            { label: 'View Applications', route: '/student/applications' },
            { label: 'Improve My Skills', route: '/student/skill-analysis' },
            { label: 'Placement Progress', route: '/student/placement' },
          ].map((act) => (
            <button
              key={act.label}
              type="button"
              onClick={() => onNavigate && onNavigate(act.route)}
              className="px-3 py-1.5 rounded-lg bg-[#1C1C1C] hover:bg-[#26231C] border border-[#2E2E2E] hover:border-[#D6B46A]/40 text-[11px] font-semibold text-white hover:text-[#D6B46A] transition cursor-pointer"
            >
              {act.label}
            </button>
          ))}
        </div>
      </motion.div>

      {/* Recent Applications & Upcoming Interviews (real DB data) */}
      {((data?.recent_applications?.length || 0) > 0 || (data?.upcoming_interviews?.length || 0) > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Recent Applications</h2>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate('/student/applications')}
                className="text-xs font-semibold text-[#D6B46A] hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>
            {(data?.recent_applications || []).length === 0 ? (
              <p className="text-xs text-[#9A9A9A]">No applications submitted yet.</p>
            ) : (
              <div className="space-y-2">
                {data.recent_applications.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => onNavigate && onNavigate(`/student/applications/${app.id}`)}
                    className="w-full text-left p-3 rounded-xl bg-[#151515] border border-[#262626] hover:border-[#D6B46A]/40 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{app.job_title}</div>
                      <div className="text-[11px] text-[#9A9A9A] truncate">{app.company_name}</div>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#0B0B0B] border border-[#D6B46A]/35 text-[#D6B46A] shrink-0">
                      {app.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Upcoming Interviews</h2>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate('/student/placement')}
                className="text-xs font-semibold text-[#D6B46A] hover:underline cursor-pointer"
              >
                Placement Progress
              </button>
            </div>
            {(data?.upcoming_interviews || []).length === 0 ? (
              <p className="text-xs text-[#9A9A9A]">No upcoming interviews scheduled.</p>
            ) : (
              <div className="space-y-2">
                {data.upcoming_interviews.map((iv) => (
                  <div
                    key={iv.id}
                    className="p-3 rounded-xl bg-[#151515] border border-[#262626] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{iv.title}</div>
                      <div className="text-[11px] text-[#9A9A9A] truncate">
                        {iv.company_name} {iv.interview_date ? `• ${iv.interview_date}` : ''} {iv.start_time || ''}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#0B0B0B] border border-[#303030] text-[#D4D4D4] shrink-0">
                      {iv.source === 'campus' ? 'Campus' : 'Tracked'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Recommended Jobs & Internships Grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recommended Jobs */}
        <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BriefcaseBusiness className="w-4 h-4 text-[#D6B46A]" />
              <h2 className="text-sm font-bold text-white">Recommended Jobs</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate('/jobs')}
              className="text-xs font-semibold text-[#D6B46A] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Browse</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recJobs.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#151515] border border-[#262626] text-xs text-[#A0A0A0] space-y-2">
              <p>No active full-time jobs synced yet.</p>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate('/jobs')}
                className="text-[#D6B46A] font-semibold hover:underline cursor-pointer"
              >
                Open Jobs page to sync live openings →
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {recJobs.slice(0, 3).map((job) => (
                <div
                  key={job.id}
                  onClick={() => onNavigate && onNavigate('/jobs')}
                  className="p-3.5 rounded-xl bg-[#151515] border border-[#262626] hover:border-[#D6B46A]/40 transition-colors cursor-pointer flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-semibold text-white truncate">{job.title}</h3>
                    <p className="text-[11px] text-[#A0A0A0] mt-0.5 truncate">
                      {job.company_name} • {job.work_mode}
                    </p>
                  </div>
                  {typeof job.match_percentage === 'number' && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#0B0B0B] border border-[#D6B46A]/35 text-[#D6B46A] shrink-0">
                      {job.match_percentage}% Match
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recommended Internships */}
        <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#D6B46A]" />
              <h2 className="text-sm font-bold text-white">Recommended Internships</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate('/jobs')}
              className="text-xs font-semibold text-[#D6B46A] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Explore</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recInternships.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#151515] border border-[#262626] text-xs text-[#A0A0A0] space-y-2">
              <p>No active internships synced yet.</p>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate('/jobs')}
                className="text-[#D6B46A] font-semibold hover:underline cursor-pointer"
              >
                Sync live internships on Jobs page →
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {recInternships.slice(0, 3).map((intern) => (
                <div
                  key={intern.id}
                  onClick={() => onNavigate && onNavigate('/jobs')}
                  className="p-3.5 rounded-xl bg-[#151515] border border-[#262626] hover:border-[#D6B46A]/40 transition-colors cursor-pointer flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-semibold text-white truncate">{intern.title}</h3>
                    <p className="text-[11px] text-[#A0A0A0] mt-0.5 truncate">
                      {intern.company_name} • {intern.location}
                    </p>
                  </div>
                  {typeof intern.match_percentage === 'number' && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#0B0B0B] border border-[#D6B46A]/35 text-[#D6B46A] shrink-0">
                      {intern.match_percentage}% Match
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Skill Development & Recent Activity ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Skill Development Progress */}
        <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-[#D6B46A]" />
              <h2 className="text-sm font-bold text-white">Skill Development</h2>
            </div>
            <span className="text-xs font-mono text-[#D6B46A]">
              {data?.skill_progress?.skills_count || 0} Tracked
            </span>
          </div>

          {skills.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#151515] border border-[#262626] text-xs text-[#A0A0A0]">
              Add skills to your Profile or upload a Resume to track skill development and gaps.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {skills.map((sk) => (
                  <span
                    key={sk}
                    className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-[#151515] border border-[#262626] text-white"
                  >
                    {sk}
                  </span>
                ))}
              </div>

              {missingSkills.length > 0 && (
                <div className="pt-2 border-t border-[#262626]">
                  <p className="text-[10px] font-mono uppercase text-[#A0A0A0] mb-1.5">
                    Recommended Skill Gaps to Build
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {missingSkills.map((ms) => (
                      <span
                        key={ms}
                        className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#0B0B0B] border border-[#D6B46A]/35 text-[#D6B46A]"
                      >
                        + {ms}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="rounded-2xl bg-[#191919] border border-[#262626] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#D6B46A]" />
              <h2 className="text-sm font-bold text-white">Recent Activity</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate('/resume')}
              className="text-xs font-semibold text-[#D6B46A] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Resumes</span>
            </button>
          </div>

          {activities.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#151515] border border-[#262626] text-xs text-[#A0A0A0]">
              No activity recorded yet. Create or upload a resume to get started.
            </div>
          ) : (
            <div className="space-y-2.5">
              {activities.map((act) => (
                <div
                  key={act.id}
                  className="p-3 rounded-xl bg-[#151515] border border-[#262626] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{act.title}</p>
                    <p className="text-[10px] font-mono text-[#A0A0A0] mt-0.5">
                      {act.timestamp ? new Date(act.timestamp).toLocaleDateString() : ''}
                    </p>
                  </div>
                  {act.badge && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#0B0B0B] border border-[#D6B46A]/30 text-[#D6B46A] shrink-0">
                      {act.badge}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
