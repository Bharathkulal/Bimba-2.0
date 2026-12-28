import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  BellRing,
  CheckCheck,
  Search,
  ShieldAlert,
  RotateCcw,
  Check,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import AdminPagination from '../../components/AdminPagination';
import {
  DevOpsSectionCard,
  DevOpsStatePanel,
  DevOpsSummaryCard,
} from '../components/DevOpsUI';

const POLL_INTERVAL_MS = 30000;

const SEVERITY_BADGES = {
  INFO: 'bg-slate-100 text-slate-700 border-slate-200',
  WARNING: 'bg-amber-50 text-amber-700 border-amber-200',
  ERROR: 'bg-orange-50 text-orange-700 border-orange-200',
  CRITICAL: 'bg-red-50 text-red-700 border-red-200',
  RECOVERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${d.toISOString().replace('T', ' ').slice(0, 19)} UTC`;
}

function SeverityBadge({ severity }) {
  const key = String(severity || 'INFO').toUpperCase();
  const cls = SEVERITY_BADGES[key] || SEVERITY_BADGES.INFO;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cls}`}>
      {key}
    </span>
  );
}

export default function DevOpsAlerts() {
  const outlet = useOutletContext() || {};
  const refreshNonce = outlet.refreshNonce || 0;
  const setParentUnread = outlet.setUnreadAlerts;

  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const fetchAlerts = useCallback(async ({ silent = false } = {}) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) {
      setState((prev) => ({ ...prev, loading: !prev.data, error: '' }));
    }
    try {
      const res = await adminApi.getDevOpsAlerts({
        search: search.trim(),
        severity,
        status: statusFilter,
        page,
        page_size: 20,
      });
      if (!mountedRef.current) return;
      setState({ data: res, loading: false, error: '' });
      if (setParentUnread && typeof res?.unread_count === 'number') {
        setParentUnread(res.unread_count);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (!silent) {
        setState({
          data: null,
          loading: false,
          error: err?.message || 'Unable to load DevOps alerts.',
        });
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [search, severity, statusFilter, page, setParentUnread]);

  useEffect(() => {
    mountedRef.current = true;
    const t = setTimeout(() => fetchAlerts({ silent: false }), 150);
    return () => {
      mountedRef.current = false;
      clearTimeout(t);
    };
  }, [fetchAlerts, refreshNonce]);

  useEffect(() => {
    const intervalId = setInterval(() => fetchAlerts({ silent: true }), POLL_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, [fetchAlerts]);

  const handleMarkRead = async (id) => {
    setBusyId(id);
    try {
      await adminApi.markDevOpsAlertRead(id);
      await fetchAlerts({ silent: true });
    } catch {
      // keep current state cleanly
    } finally {
      if (mountedRef.current) setBusyId('');
    }
  };

  const handleResolve = async (id) => {
    setBusyId(id);
    try {
      await adminApi.resolveDevOpsAlert(id);
      await fetchAlerts({ silent: true });
    } catch {
      // keep current state cleanly
    } finally {
      if (mountedRef.current) setBusyId('');
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await adminApi.markAllDevOpsAlertsRead();
      await fetchAlerts({ silent: true });
    } catch {
      // keep current state cleanly
    } finally {
      if (mountedRef.current) setMarkingAll(false);
    }
  };

  const data = state.data;
  const items = data?.items || [];
  const total = data?.total || 0;
  const totalPages = data?.total_pages || 1;
  const hasFilters = Boolean(search.trim() || severity !== 'all' || statusFilter !== 'all');

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Alerts & Messages</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Automatically generated from real backend logs and recovery events. Polls every 30s while open.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchAlerts({ silent: false })}
            disabled={state.loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${state.loading ? 'animate-spin' : ''}`} />
            <span>Reload</span>
          </button>
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={markingAll || (data?.unread_count || 0) === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{markingAll ? 'Updating...' : 'Mark All Read'}</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard
          label="Unread Alerts"
          value={data ? String(data.unread_count) : '—'}
          statusText={data ? 'Live DB count' : 'Loading...'}
          icon={BellRing}
          loading={state.loading && !data}
          index={0}
        />
        <DevOpsSummaryCard
          label="Critical Active"
          value={data ? String(data.critical_active_count) : '—'}
          statusText={data ? 'Live DB count' : 'Loading...'}
          icon={ShieldAlert}
          loading={state.loading && !data}
          index={1}
        />
        <DevOpsSummaryCard
          label="Active Alerts"
          value={data ? String(data.active_count) : '—'}
          statusText={data ? 'Live DB count' : 'Loading...'}
          icon={BellRing}
          loading={state.loading && !data}
          index={2}
        />
        <DevOpsSummaryCard
          label="Resolved"
          value={data ? String(data.resolved_count) : '—'}
          statusText={data ? 'Live DB count' : 'Loading...'}
          icon={CheckCircle2}
          loading={state.loading && !data}
          index={3}
        />
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search alerts or services..."
              aria-label="Search alerts and messages"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            />
          </div>

          <select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
            aria-label="Filter alerts by severity"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Severities</option>
            <option value="INFO">INFO</option>
            <option value="WARNING">WARNING</option>
            <option value="ERROR">ERROR</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="RECOVERED">RECOVERED</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter alerts by status"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Statuses</option>
            <option value="unread">Unread</option>
            <option value="active">Active</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              Showing {total.toLocaleString()} matching alert{total === 1 ? '' : 's'}.
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSeverity('all');
                setStatusFilter('all');
                setPage(1);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        )}
      </div>

      {/* Messages Feed */}
      <DevOpsSectionCard
        title="DevOps Messages"
        subtitle="Sanitized, deduplicated operational alerts stored in MongoDB (devops_alerts)"
        icon={BellRing}
        headerRight={
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200 tabular-nums">
            {total.toLocaleString()} total
          </span>
        }
      >
        {state.loading && !data ? (
          <DevOpsStatePanel state="loading" />
        ) : state.error ? (
          <DevOpsStatePanel
            state="error"
            title="Unable to load alerts"
            description={state.error}
            onRetry={() => fetchAlerts({ silent: false })}
          />
        ) : items.length === 0 ? (
          <DevOpsStatePanel
            state="empty"
            icon={BellRing}
            title={hasFilters ? 'No alerts match your filters' : 'No DevOps alerts generated yet'}
            description="Alerts appear automatically when real backend failures, warnings, or service recoveries are recorded."
          />
        ) : (
          <div className="space-y-3">
            {items.map((alert) => {
              const isResolved = alert.status === 'resolved';
              const isBusy = busyId === alert.id;
              return (
                <div
                  key={alert.id}
                  className={`p-4 rounded-xl border transition ${
                    !alert.is_read
                      ? 'bg-orange-50/30 border-orange-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={alert.severity} />
                        <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                          {alert.service}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                            isResolved
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {isResolved ? 'Resolved' : 'Active'}
                        </span>
                        {alert.occurrence_count > 1 && (
                          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                            ×{alert.occurrence_count}
                          </span>
                        )}
                        {!alert.is_read && (
                          <span className="w-2 h-2 rounded-full bg-orange-600 shrink-0" title="Unread" />
                        )}
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900 break-words">
                        {alert.title}
                      </h3>
                      <p className="text-xs text-slate-600 break-words leading-relaxed">
                        {alert.message}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-400">
                        <span>Last seen: {formatTime(alert.last_seen_at)}</span>
                        {alert.resolved_at && <span>Resolved: {formatTime(alert.resolved_at)}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!alert.is_read && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkRead(alert.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:border-orange-300 hover:text-orange-700 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Mark Read</span>
                        </button>
                      )}
                      {!isResolved && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleResolve(alert.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Resolve</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            <AdminPagination
              page={page}
              totalPages={totalPages}
              total={total}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          </div>
        )}
      </DevOpsSectionCard>
    </div>
  );
}
