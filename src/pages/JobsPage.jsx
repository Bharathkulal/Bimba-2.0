import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BriefcaseBusiness,
  Search,
  MapPin,
  Bookmark,
  ExternalLink,
  CheckCircle2,
  RefreshCw,
  Loader2,
  AlertCircle,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { jobsApi } from '../services/careerApi';

export default function JobsPage() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [syncNotice, setSyncNotice] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [categoryTab, setCategoryTab] = useState('all'); // 'all' | 'Full-Time' | 'Internship' | 'saved' | 'applied'
  const [workMode, setWorkMode] = useState('all'); // 'all' | 'Remote' | 'Hybrid' | 'On-site'

  const [selectedJob, setSelectedJob] = useState(null);
  const [busyJobId, setBusyJobId] = useState(null);

  const loadJobs = async (autoSync = true) => {
    setLoading(true);
    setError('');
    try {
      const params = {
        q: searchQuery.trim() || undefined,
        location: locationFilter.trim() || undefined,
        workMode,
        jobType: categoryTab === 'Full-Time' || categoryTab === 'Internship' ? categoryTab : 'all',
        savedOnly: categoryTab === 'saved',
        appliedOnly: categoryTab === 'applied',
        autoSync,
      };
      const list = await jobsApi.listJobs(params);
      setJobs(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message || 'Failed to load jobs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadJobs(true);
  }, [categoryTab, workMode]);

  const handleSyncLive = async () => {
    setSyncing(true);
    setError('');
    setSyncNotice('');
    try {
      const res = await jobsApi.syncLiveJobs();
      setSyncNotice(
        `Synced ${res.fetched_count} live openings (${res.upserted_count} new) from ${res.sources_succeeded.join(', ')}.`
      );
      await loadJobs(false);
    } catch (err) {
      setError(err.message || 'Could not sync live jobs.');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleSave = async (job) => {
    setBusyJobId(job.id);
    try {
      if (job.is_saved) {
        await jobsApi.unsaveJob(job.id);
      } else {
        await jobsApi.saveJob(job.id);
      }
      setJobs((prev) =>
        prev.map((j) => (j.id === job.id ? { ...j, is_saved: !job.is_saved } : j))
      );
      if (selectedJob?.id === job.id) {
        setSelectedJob((prev) => (prev ? { ...prev, is_saved: !job.is_saved } : null));
      }
    } catch (err) {
      setError(err.message || 'Failed to update saved state.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleTrackApplication = async (job) => {
    setBusyJobId(job.id);
    try {
      await jobsApi.applyToJob(job.id, {});
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id ? { ...j, is_applied: true, application_status: 'Applied' } : j
        )
      );
      if (selectedJob?.id === job.id) {
        setSelectedJob((prev) =>
          prev ? { ...prev, is_applied: true, application_status: 'Applied' } : null
        );
      }
    } catch (err) {
      setError(err.message || 'Failed to track application.');
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-[#151515] border border-[#262626] p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-widest text-[#D6B46A]">
            LIVE JOBS &amp; INTERNSHIPS
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Jobs &amp; Internships
          </h1>
          <p className="text-xs sm:text-sm text-[#A0A0A0] mt-1">
            Real openings matched against your extracted resume skills and career preferences.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSyncLive}
          disabled={syncing}
          className="w-full sm:w-auto px-4 py-3 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing Live Feeds...' : 'Sync Live Jobs'}</span>
        </button>
      </div>

      {syncNotice && (
        <div className="p-3.5 rounded-xl bg-[#131C14] border border-emerald-500/40 text-emerald-300 text-xs">
          {syncNotice}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[#1C1212] border border-red-500/40 text-red-200 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadJobs(false)}
            className="px-3 py-1 rounded-lg bg-[#2A1818] text-white text-xs cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Search & Filter Controls */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadJobs(false);
        }}
        className="rounded-2xl bg-[#191919] border border-[#262626] p-4 sm:p-5 space-y-3.5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="relative sm:col-span-6">
            <Search className="w-4 h-4 text-[#A0A0A0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, company, or skill (Python, React...)"
              className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl pl-10 pr-3 py-2.5 text-sm text-white outline-none"
            />
          </div>

          <div className="relative sm:col-span-4">
            <MapPin className="w-4 h-4 text-[#A0A0A0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              placeholder="Filter location (Worldwide, Berlin...)"
              className="w-full bg-[#0B0B0B] border border-[#262626] focus:border-[#D6B46A] rounded-xl pl-10 pr-3 py-2.5 text-sm text-white outline-none"
            />
          </div>

          <button
            type="submit"
            className="sm:col-span-2 py-2.5 px-4 rounded-xl bg-[#151515] hover:bg-[#222222] border border-[#D6B46A]/40 text-xs font-bold text-[#D6B46A] uppercase cursor-pointer"
          >
            Search
          </button>
        </div>

        {/* Category & Work Mode Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {[
              ['all', 'All'],
              ['Full-Time', 'Jobs'],
              ['Internship', 'Internships'],
              ['saved', 'Saved'],
              ['applied', 'Applied'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCategoryTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  categoryTab === id
                    ? 'bg-[#D6B46A] text-black'
                    : 'bg-[#151515] text-[#A0A0A0] hover:text-white border border-[#262626]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['all', 'Remote', 'Hybrid', 'On-site'].map((wm) => (
              <button
                key={wm}
                type="button"
                onClick={() => setWorkMode(wm)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono cursor-pointer transition-colors ${
                  workMode === wm
                    ? 'bg-[#26231C] border border-[#D6B46A]/50 text-[#D6B46A]'
                    : 'bg-[#151515] text-[#A0A0A0] border border-[#262626]'
                }`}
              >
                {wm === 'all' ? 'All Modes' : wm}
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Listings */}
      {loading ? (
        <div className="py-16 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#D6B46A] mx-auto" />
          <p className="text-xs font-mono text-[#A0A0A0]">Fetching matching jobs...</p>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl bg-[#191919] border border-[#262626] p-10 text-center space-y-3">
          <BriefcaseBusiness className="w-8 h-8 text-[#D6B46A] mx-auto" />
          <h3 className="text-sm font-bold text-white">No matching jobs found</h3>
          <p className="text-xs text-[#A0A0A0] max-w-md mx-auto">
            Try clearing your search filters or click &ldquo;Sync Live Jobs&rdquo; to pull fresh real-world listings from Remotive and Arbeitnow.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {jobs.map((job) => (
            <motion.div
              key={job.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl bg-[#191919] border border-[#262626] hover:border-[#D6B46A]/40 p-5 space-y-3.5 transition-colors"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-white">{job.title}</h2>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#151515] border border-[#262626] text-[#D6B46A]">
                      {job.job_type}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#151515] border border-[#262626] text-[#A0A0A0]">
                      {job.work_mode}
                    </span>
                  </div>
                  <p className="text-xs text-[#A0A0A0]">
                    <strong className="text-white">{job.company_name}</strong> • {job.location}
                    {job.salary ? ` • ${job.salary}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {typeof job.match_percentage === 'number' && (
                    <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-[#151515] border border-[#D6B46A]/40 text-[#D6B46A]">
                      {job.match_percentage}% Match
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={busyJobId === job.id}
                    onClick={() => handleToggleSave(job)}
                    className={`p-2 rounded-xl border cursor-pointer ${
                      job.is_saved
                        ? 'bg-[#26231C] border-[#D6B46A]/50 text-[#D6B46A]'
                        : 'bg-[#151515] border-[#262626] text-[#A0A0A0] hover:text-white'
                    }`}
                    title={job.is_saved ? 'Remove from saved' : 'Save job'}
                  >
                    <Bookmark className="w-4 h-4" fill={job.is_saved ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>

              {job.skills_required?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {job.skills_required.map((sk) => {
                    const isMatched = job.matched_skills?.includes(sk);
                    return (
                      <span
                        key={sk}
                        className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                          isMatched
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-[#151515] border-[#262626] text-[#A0A0A0]'
                        }`}
                      >
                        {sk}
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-[#262626] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-mono text-[#A0A0A0]">
                  <span>Source: {job.source}</span>
                  {job.is_applied && (
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {job.application_status || 'Applied'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setSelectedJob(job)}
                    className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-[#151515] hover:bg-[#222222] border border-[#262626] text-xs font-semibold text-white cursor-pointer"
                  >
                    Details
                  </button>
                  {!job.is_applied && (
                    <button
                      type="button"
                      disabled={busyJobId === job.id}
                      onClick={() => handleTrackApplication(job)}
                      className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-[#26231C] border border-[#D6B46A]/40 text-xs font-semibold text-[#D6B46A] cursor-pointer"
                    >
                      Mark Applied
                    </button>
                  )}
                  {job.external_url && (
                    <a
                      href={job.external_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-[#D6B46A] hover:bg-[#E4C680] text-black font-bold text-xs inline-flex items-center justify-center gap-1.5"
                    >
                      <span>Apply Externally</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Details Modal */}
      <AnimatePresence>
        {selectedJob && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-xl bg-[#151515] border border-[#292929] rounded-2xl p-6 max-h-[85vh] overflow-y-auto space-y-4"
            >
              <div className="flex items-start justify-between border-b border-[#262626] pb-3">
                <div>
                  <h3 className="text-lg font-bold text-white">{selectedJob.title}</h3>
                  <p className="text-xs text-[#D6B46A] mt-0.5">
                    {selectedJob.company_name} • {selectedJob.location}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedJob(null)}
                  className="p-1.5 rounded-lg bg-[#191919] text-[#A0A0A0] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedJob.salary && (
                <div className="text-xs font-mono text-white bg-[#191919] p-3 rounded-xl border border-[#262626]">
                  Compensation / Stipend: <span className="text-[#D6B46A]">{selectedJob.salary}</span>
                </div>
              )}

              <div className="text-xs text-[#A0A0A0] leading-relaxed whitespace-pre-wrap">
                {selectedJob.description || 'No additional description provided by source.'}
              </div>

              <div className="pt-4 border-t border-[#262626] flex flex-wrap justify-end gap-2">
                {!selectedJob.is_applied && (
                  <button
                    type="button"
                    onClick={() => handleTrackApplication(selectedJob)}
                    className="px-4 py-2 rounded-xl bg-[#191919] border border-[#D6B46A]/40 text-xs font-semibold text-[#D6B46A] cursor-pointer"
                  >
                    Track Application
                  </button>
                )}
                {selectedJob.external_url && (
                  <a
                    href={selectedJob.external_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl bg-[#D6B46A] text-black font-bold text-xs inline-flex items-center gap-1.5"
                  >
                    <span>Open External Posting</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
