import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { FileCog, RotateCcw, Search, RefreshCw } from 'lucide-react';
import { RESUME_PIPELINE_STAGES } from '../devopsConfig';
import {
  DevOpsDisabledAction,
  DevOpsSectionCard,
  DevOpsStatePanel,
  NotConnectedBadge,
} from '../components/DevOpsUI';

export default function DevOpsResumePipeline() {
  const outlet = useOutletContext() || {};
  const loading = Boolean(outlet.refreshing);

  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('all');
  const [status, setStatus] = useState('all');

  const hasFilters = Boolean(search.trim() || stage !== 'all' || status !== 'all');

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Resume Pipeline</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Monitor intake, text extraction, AI parsing, ATS scoring, and PDF export pipeline health.
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          <DevOpsDisabledAction
            icon={RefreshCw}
            label="Retry Failed Jobs"
            reason="Pipeline job queue telemetry is not connected yet."
          />
          <span className="text-[11px] text-slate-400">Available once queue telemetry is connected</span>
        </div>
      </div>

      {/* Stage Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {RESUME_PIPELINE_STAGES.map((item, idx) => (
          <div
            key={item.key}
            className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 min-w-0"
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-orange-600">
                  Stage {idx + 1}
                </span>
                <span className="text-xs font-semibold text-slate-700 tabular-nums">—</span>
              </div>
              <h3 className="text-sm font-semibold text-slate-900 leading-snug">{item.name}</h3>
              <p className="text-[11px] text-slate-500 leading-relaxed">{item.description}</p>
            </div>
            <div className="pt-2 border-t border-slate-100">
              <NotConnectedBadge label="Not connected yet" />
            </div>
          </div>
        ))}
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
              placeholder="Search job ID or file name..."
              aria-label="Search pipeline jobs"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            />
          </div>

          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            aria-label="Filter pipeline jobs by stage"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Stages</option>
            {RESUME_PIPELINE_STAGES.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter pipeline jobs by status"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Statuses</option>
            <option value="queued">Queued</option>
            <option value="processing">Processing</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              Pipeline telemetry is not connected yet.
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStage('all');
                setStatus('all');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        )}
      </div>

      {/* Jobs Table */}
      <DevOpsSectionCard
        title="Pipeline Processing Queue"
        subtitle="Execution traces and processing stage errors (separate from Resume Management)"
        icon={FileCog}
        headerRight={<NotConnectedBadge label="Not connected yet" />}
      >
        <div className="hidden md:grid md:grid-cols-12 gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
          <div className="col-span-2">Job ID</div>
          <div className="col-span-3">Stage</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-2">Duration</div>
          <div className="col-span-3">Error Summary</div>
        </div>

        <DevOpsStatePanel
          state={loading ? 'loading' : 'empty'}
          icon={FileCog}
          title={hasFilters ? 'No connected pipeline jobs match these filters' : 'Resume pipeline telemetry is not connected yet'}
          description="Live processing duration, retry counts, and stage-level failure diagnostics will appear here once connected."
        />
      </DevOpsSectionCard>
    </div>
  );
}
