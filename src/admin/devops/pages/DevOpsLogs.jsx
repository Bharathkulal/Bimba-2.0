import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ScrollText, Search, Download, RotateCcw } from 'lucide-react';
import {
  DevOpsDisabledAction,
  DevOpsSectionCard,
  DevOpsStatePanel,
  NotConnectedBadge,
} from '../components/DevOpsUI';

export default function DevOpsLogs() {
  const outlet = useOutletContext() || {};
  const loading = Boolean(outlet.refreshing);

  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('all');
  const [service, setService] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const hasFilters = Boolean(
    search.trim() || severity !== 'all' || service !== 'all' || dateFrom || dateTo
  );

  const resetFilters = () => {
    setSearch('');
    setSeverity('all');
    setService('all');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">System Logs</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Search and filter backend, database, AI gateway, and frontend runtime logs.
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          <DevOpsDisabledAction
            icon={Download}
            label="Export Logs"
            reason="Log export will be available after backend log ingestion is connected."
          />
          <span className="text-[11px] text-slate-400">Available once log stream is connected</span>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative sm:col-span-2 lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search message, request ID, or module..."
              aria-label="Search system logs"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 transition"
            />
          </div>

          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            aria-label="Filter by severity"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
          >
            <option value="all">All Severities</option>
            <option value="INFO">INFO</option>
            <option value="WARNING">WARNING</option>
            <option value="ERROR">ERROR</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>

          <select
            value={service}
            onChange={(e) => setService(e.target.value)}
            aria-label="Filter by service"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
          >
            <option value="all">All Services</option>
            <option value="backend">FastAPI Backend</option>
            <option value="mongodb">MongoDB Atlas</option>
            <option value="ai_gateway">AI Gateway</option>
            <option value="resume_pipeline">Resume Pipeline</option>
            <option value="frontend">Frontend Client</option>
          </select>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              className="w-full min-w-0 h-9 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              className="w-full min-w-0 h-9 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
            />
          </div>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              Filters active — results will apply automatically once logs are connected.
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        )}
      </div>

      {/* Log Stream Card */}
      <DevOpsSectionCard
        title="Log Stream"
        subtitle="Structured application and infrastructure log entries"
        icon={ScrollText}
        headerRight={<NotConnectedBadge label="Not connected yet" />}
      >
        {/* Table headers on desktop for structural clarity */}
        <div className="hidden md:grid md:grid-cols-12 gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
          <div className="col-span-2">Timestamp</div>
          <div className="col-span-2">Severity</div>
          <div className="col-span-2">Service</div>
          <div className="col-span-4">Message</div>
          <div className="col-span-2">Request ID</div>
        </div>

        <DevOpsStatePanel
          state={loading ? 'loading' : 'empty'}
          icon={ScrollText}
          title={hasFilters ? 'No connected logs match these filters' : 'Log stream is not connected yet'}
          description="Connect the FastAPI and hosting log aggregator in a future DevOps phase to inspect live, searchable events here."
        />
      </DevOpsSectionCard>
    </div>
  );
}
