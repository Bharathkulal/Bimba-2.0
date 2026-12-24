import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Rocket,
  GitBranch,
  Globe,
  Server,
  Search,
  RotateCcw,
  Play,
  CheckCircle2,
} from 'lucide-react';
import {
  DevOpsDisabledAction,
  DevOpsSectionCard,
  DevOpsStatePanel,
  DevOpsSummaryCard,
  NotConnectedBadge,
} from '../components/DevOpsUI';

export default function DevOpsDeployments() {
  const outlet = useOutletContext() || {};
  const loading = Boolean(outlet.refreshing);

  const [search, setSearch] = useState('');
  const [environment, setEnvironment] = useState('all');
  const [status, setStatus] = useState('all');

  const hasFilters = Boolean(search.trim() || environment !== 'all' || status !== 'all');

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">CI/CD & Deployments</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            View GitHub Actions workflow runs, Vercel frontend previews, and Render backend deployments.
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          <DevOpsDisabledAction
            icon={Play}
            label="Trigger Deployment"
            reason="Manual deployment triggers require authenticated CI/CD hook integration."
          />
          <span className="text-[11px] text-slate-400">Available once CI/CD API is connected</span>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard label="Frontend (Vercel)" value="—" icon={Globe} loading={loading} index={0} />
        <DevOpsSummaryCard label="Backend (Render)" value="—" icon={Server} loading={loading} index={1} />
        <DevOpsSummaryCard label="Latest CI Run" value="—" icon={GitBranch} loading={loading} index={2} />
        <DevOpsSummaryCard label="Deployment Success Rate" value="—" icon={CheckCircle2} loading={loading} index={3} />
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search commit, branch, or workflow..."
              aria-label="Search deployments"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            />
          </div>

          <select
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
            aria-label="Filter deployments by environment"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Environments</option>
            <option value="production">Production</option>
            <option value="preview">Preview</option>
            <option value="ci">CI Check</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter deployments by status"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Statuses</option>
            <option value="queued">Queued</option>
            <option value="running">Running</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              CI/CD deployment feeds are not connected yet.
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setEnvironment('all');
                setStatus('all');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        )}
      </div>

      {/* History */}
      <DevOpsSectionCard
        title="Deployment History"
        subtitle="Build, verification, and release records"
        icon={Rocket}
        headerRight={<NotConnectedBadge label="Not connected yet" />}
      >
        <div className="hidden md:grid md:grid-cols-12 gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
          <div className="col-span-3">Service / Workflow</div>
          <div className="col-span-2">Environment</div>
          <div className="col-span-3">Branch / Commit</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-2">Duration</div>
        </div>

        <DevOpsStatePanel
          state={loading ? 'loading' : 'empty'}
          icon={Rocket}
          title={hasFilters ? 'No connected deployments match these filters' : 'CI/CD feed is not connected yet'}
          description="GitHub Actions, Vercel, and Render deployment records will populate here once webhooks or API connectors are enabled."
        />
      </DevOpsSectionCard>
    </div>
  );
}
