import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  Clock,
  CheckCircle2,
  Plus,
  Search,
  RotateCcw,
  Activity,
} from 'lucide-react';
import {
  DevOpsDisabledAction,
  DevOpsSectionCard,
  DevOpsStatePanel,
  DevOpsSummaryCard,
  NotConnectedBadge,
} from '../components/DevOpsUI';

export default function DevOpsIncidents() {
  const outlet = useOutletContext() || {};
  const loading = Boolean(outlet.refreshing);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [priority, setPriority] = useState('all');

  const hasFilters = Boolean(search.trim() || status !== 'all' || priority !== 'all');

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Incidents</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track service outages, degradations, root-cause notes, and recovery timelines.
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          <DevOpsDisabledAction
            icon={Plus}
            label="Report Incident"
            reason="Incident creation requires backend incident storage."
          />
          <span className="text-[11px] text-slate-400">Available once incident API is connected</span>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard label="Open Incidents" value="—" icon={AlertTriangle} loading={loading} index={0} />
        <DevOpsSummaryCard label="Investigating" value="—" icon={Activity} loading={loading} index={1} />
        <DevOpsSummaryCard label="Resolved (30d)" value="—" icon={CheckCircle2} loading={loading} index={2} />
        <DevOpsSummaryCard label="Avg Recovery Time" value="—" icon={Clock} loading={loading} index={3} />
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
              placeholder="Search incident ID, title, or service..."
              aria-label="Search incidents"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            />
          </div>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter incidents by status"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="investigating">Investigating</option>
            <option value="mitigated">Mitigated</option>
            <option value="resolved">Resolved</option>
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            aria-label="Filter incidents by priority"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Priorities</option>
            <option value="sev1">SEV-1 Critical</option>
            <option value="sev2">SEV-2 High</option>
            <option value="sev3">SEV-3 Moderate</option>
            <option value="sev4">SEV-4 Low</option>
          </select>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              Incident records are not connected yet.
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatus('all');
                setPriority('all');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        )}
      </div>

      {/* Incident List */}
      <DevOpsSectionCard
        title="Incident Register"
        subtitle="Active and historical operational incidents"
        icon={AlertTriangle}
        headerRight={<NotConnectedBadge label="Not connected yet" />}
      >
        <div className="hidden md:grid md:grid-cols-12 gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
          <div className="col-span-2">ID</div>
          <div className="col-span-4">Title</div>
          <div className="col-span-2">Priority</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-2">Updated</div>
        </div>

        <DevOpsStatePanel
          state={loading ? 'loading' : 'empty'}
          icon={AlertTriangle}
          title={hasFilters ? 'No connected incidents match these filters' : 'No incident source connected yet'}
          description="Connect incident management endpoints in a future phase to track outages and resolution timelines."
        />
      </DevOpsSectionCard>
    </div>
  );
}
