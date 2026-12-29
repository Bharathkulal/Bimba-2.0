import React, { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  Clock,
  CheckCircle2,
  Plus,
  Search,
  RotateCcw,
  Activity,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import {
  DevOpsDisabledAction,
  DevOpsSectionCard,
  DevOpsStatePanel,
  DevOpsStatusBadge,
  DevOpsSummaryCard,
  NotConnectedBadge,
} from '../components/DevOpsUI';

export default function DevOpsIncidents() {
  const outlet = useOutletContext() || {};
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [priority, setPriority] = useState('all');
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [actingId, setActingId] = useState('');

  const hasFilters = Boolean(search.trim() || status !== 'all' || priority !== 'all');

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getDevOpsIncidents({
        search: search.trim(),
        status,
        priority,
        page_size: 25,
      });
      setPayload(res || null);
    } catch {
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, [search, status, priority]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents, outlet.refreshTick]);

  const handleRecover = async (incidentId) => {
    setActingId(incidentId);
    setFeedback('');
    try {
      const res = await adminApi.recoverDevOpsIncident(incidentId);
      setFeedback(res?.message || 'Safe recovery check completed.');
      await loadIncidents();
    } catch (err) {
      setFeedback(err?.message || 'Recovery check failed.');
    } finally {
      setActingId('');
    }
  };

  const handleResolve = async (incidentId) => {
    setActingId(incidentId);
    setFeedback('');
    try {
      await adminApi.resolveDevOpsIncident(incidentId, 'Resolved via Admin DevOps Center.');
      setFeedback('Incident marked resolved.');
      await loadIncidents();
    } catch (err) {
      setFeedback(err?.message || 'Could not resolve incident.');
    } finally {
      setActingId('');
    }
  };

  const busy = Boolean(outlet.refreshing) || loading;
  const items = payload?.items || [];
  const summary = payload?.summary;

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Incidents</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track grouped error diagnostics, probable causes, recovery attempts, and resolution timelines.
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          <DevOpsDisabledAction
            icon={Plus}
            label="Report Incident"
            reason="Incidents are automatically grouped from real sanitized backend error logs."
          />
          <span className="text-[11px] text-slate-400">Auto-populated from backend diagnostics</span>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard
          label="Open Incidents"
          value={summary ? String(summary.open_count ?? 0) : '—'}
          statusText={summary ? 'Live' : 'Not connected yet'}
          icon={AlertTriangle}
          loading={busy}
          index={0}
        />
        <DevOpsSummaryCard
          label="Manual Review"
          value={summary ? String(summary.manual_review_count ?? 0) : '—'}
          statusText={summary ? 'Flagged' : 'Not connected yet'}
          icon={ShieldAlert}
          loading={busy}
          index={1}
        />
        <DevOpsSummaryCard
          label="Resolved"
          value={summary ? String(summary.resolved_count ?? 0) : '—'}
          statusText={summary ? 'Live' : 'Not connected yet'}
          icon={CheckCircle2}
          loading={busy}
          index={2}
        />
        <DevOpsSummaryCard
          label="SEV-1 Critical"
          value={summary ? String(summary.sev1_count ?? 0) : '—'}
          statusText={summary ? 'Live' : 'Not connected yet'}
          icon={Clock}
          loading={busy}
          index={3}
        />
      </div>

      {feedback && (
        <div className="rounded-lg border border-orange-200 bg-orange-50 px-3.5 py-2 text-xs text-orange-800">
          {feedback}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search incident ID, category, or service..."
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
            <option value="resolved">Resolved</option>
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            aria-label="Filter incidents by priority"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Priorities</option>
            <option value="SEV-1">SEV-1 Critical</option>
            <option value="SEV-2">SEV-2 High</option>
            <option value="SEV-3">SEV-3 Moderate</option>
            <option value="SEV-4">SEV-4 Low</option>
          </select>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-end pt-2 border-t border-slate-100">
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
        subtitle="Grouped error signatures, probable causes, and safe recovery history"
        icon={Activity}
        headerRight={payload ? <DevOpsStatusBadge status="healthy" label="Connected" /> : <NotConnectedBadge label="Not connected yet" />}
      >
        {items.length > 0 ? (
          <div className="space-y-3">
            {items.map((inc) => (
              <div
                key={inc.incident_id}
                className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/40 min-w-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-slate-700">{inc.incident_id}</span>
                      <DevOpsStatusBadge status={inc.severity} label={`${inc.priority} · ${inc.severity}`} />
                      <DevOpsStatusBadge status={inc.status} />
                      {inc.manual_review_required && inc.status !== 'resolved' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          Manual review
                        </span>
                      )}
                      <span className="text-[11px] font-semibold text-slate-500">×{inc.occurrence_count}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 mt-1 break-words">
                      {inc.sanitized_message}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {inc.status !== 'resolved' && inc.safe_auto_action && (
                      <button
                        type="button"
                        disabled={actingId === inc.incident_id}
                        onClick={() => handleRecover(inc.incident_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Safe Check
                      </button>
                    )}
                    {inc.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={actingId === inc.incident_id}
                        onClick={() => handleResolve(inc.incident_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-600">
                  <div>
                    <span className="font-semibold text-slate-700">Probable cause:</span> {inc.probable_cause}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Suggested action:</span> {inc.diagnostic_recommendation}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <span>Category: {inc.category}</span>
                  <span>Service: {inc.service}</span>
                  <span>Recovery attempts: {inc.recovery_attempt_count}</span>
                  {inc.last_recovery_outcome && <span>Last outcome: {inc.last_recovery_outcome}</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <DevOpsStatePanel
            state={busy ? 'loading' : 'empty'}
            icon={AlertTriangle}
            title={
              payload
                ? 'No diagnostic incidents recorded'
                : hasFilters
                ? 'No connected incidents match these filters'
                : 'No incident source connected yet'
            }
            description="Recurring sanitized backend errors are grouped here with probable causes and safe recovery options."
          />
        )}
      </DevOpsSectionCard>
    </div>
  );
}
