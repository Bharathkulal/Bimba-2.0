import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useOutletContext } from 'react-router-dom';
import {
  ScrollText,
  Search,
  RotateCcw,
  Eye,
  X,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import AdminPagination from '../../components/AdminPagination';
import {
  DevOpsSectionCard,
  DevOpsStatePanel,
} from '../components/DevOpsUI';

const SEVERITY_BADGES = {
  INFO: 'bg-slate-100 text-slate-700 border-slate-200',
  SUCCESS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  WARNING: 'bg-amber-50 text-amber-700 border-amber-200',
  ERROR: 'bg-orange-50 text-orange-700 border-orange-200',
  CRITICAL: 'bg-red-50 text-red-700 border-red-200',
};

const DEFAULT_MODULES = [
  'api',
  'auth',
  'mongodb',
  'ai_gateway',
  'resume_pipeline',
  'job_matching',
];

function formatUtc(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${d.toISOString().replace('T', ' ').slice(0, 19)} UTC`;
}

function SeverityBadge({ severity }) {
  const sev = String(severity || 'INFO').toUpperCase();
  const cls = SEVERITY_BADGES[sev] || SEVERITY_BADGES.INFO;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cls}`}
    >
      {sev}
    </span>
  );
}

export default function DevOpsLogs() {
  const outlet = useOutletContext() || {};
  const refreshNonce = outlet.refreshNonce || 0;

  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('all');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [copied, setCopied] = useState(false);

  const fetchLogs = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const data = await adminApi.getDevOpsLogs({
        search: search.trim(),
        severity,
        module: moduleFilter,
        date_from: dateFrom,
        date_to: dateTo,
        sort,
        page,
        page_size: 20,
      });
      setState({ data, loading: false, error: '' });
    } catch (err) {
      setState({
        data: null,
        loading: false,
        error: err?.message || 'Unable to load DevOps system logs.',
      });
    }
  }, [search, severity, moduleFilter, dateFrom, dateTo, sort, page, refreshNonce]);

  useEffect(() => {
    const t = setTimeout(fetchLogs, 180);
    return () => clearTimeout(t);
  }, [fetchLogs]);

  const openDetail = async (row) => {
    setSelected(row);
    setDetailError('');
    setCopied(false);
    setDetailLoading(true);
    try {
      const fresh = await adminApi.getDevOpsLogDetail(row.log_id);
      setSelected(fresh);
    } catch (err) {
      setDetailError(err?.message || 'Could not refresh full log details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!selected) return;
    const sanitizedJson = JSON.stringify(selected, null, 2);
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(sanitizedJson);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const hasFilters = Boolean(
    search.trim() ||
      severity !== 'all' ||
      moduleFilter !== 'all' ||
      dateFrom ||
      dateTo ||
      sort !== 'newest'
  );

  const resetFilters = () => {
    setSearch('');
    setSeverity('all');
    setModuleFilter('all');
    setDateFrom('');
    setDateTo('');
    setSort('newest');
    setPage(1);
  };

  const items = state.data?.items || [];
  const total = state.data?.total || 0;
  const totalPages = state.data?.total_pages || 1;
  const retentionDays = state.data?.retention_days || 30;
  const moduleOptions = Array.from(
    new Set([...DEFAULT_MODULES, ...(state.data?.modules || [])])
  ).sort();

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">System Logs</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Structured, sanitized backend logs retained for {retentionDays} days. Updates on refresh (live streaming is not enabled).
          </p>
        </div>

        <button
          type="button"
          onClick={fetchLogs}
          disabled={state.loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer disabled:opacity-60 self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${state.loading ? 'animate-spin' : ''}`} />
          <span>Reload Logs</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative sm:col-span-2 lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search message, event code, route, or request ID..."
              aria-label="Search system logs"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 transition"
            />
          </div>

          <select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by severity"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Severities</option>
            <option value="INFO">INFO</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="WARNING">WARNING</option>
            <option value="ERROR">ERROR</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>

          <select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by module"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="all">All Modules</option>
            {moduleOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            aria-label="Sort logs"
            className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="severity">Highest Severity</option>
          </select>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="From date"
              className="w-full min-w-0 h-9 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="To date"
              className="w-full min-w-0 h-9 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 focus:outline-none focus:bg-white focus:border-orange-500"
            />
          </div>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              Showing {total.toLocaleString()} matching log record{total === 1 ? '' : 's'}.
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

      {/* Log Table / Cards */}
      <DevOpsSectionCard
        title="Application Log Entries"
        subtitle="Sanitized structured records stored in MongoDB (devops_logs)"
        icon={ScrollText}
        headerRight={
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200 tabular-nums">
            {total.toLocaleString()} total
          </span>
        }
      >
        {state.loading ? (
          <DevOpsStatePanel state="loading" />
        ) : state.error ? (
          <DevOpsStatePanel
            state="error"
            title="Unable to load system logs"
            description={state.error}
            onRetry={fetchLogs}
          />
        ) : items.length === 0 ? (
          <DevOpsStatePanel
            state="empty"
            icon={ScrollText}
            title={hasFilters ? 'No logs match your filters' : 'No DevOps logs recorded yet'}
            description={
              hasFilters
                ? 'Try adjusting search terms, severity, module, or date range.'
                : 'Real operational events (slow requests, 401/403/429/5xx, AI fallbacks, resume extraction, DB issues, and unhandled exceptions) will appear here as they occur.'
            }
          />
        ) : (
          <div className="space-y-4">
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto -mx-1 px-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 pr-3">Timestamp (UTC)</th>
                    <th className="py-2.5 px-3">Severity</th>
                    <th className="py-2.5 px-3">Module / Event</th>
                    <th className="py-2.5 px-3">Message</th>
                    <th className="py-2.5 px-3">HTTP</th>
                    <th className="py-2.5 px-3">Request ID</th>
                    <th className="py-2.5 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {items.map((row) => (
                    <tr key={row.log_id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 pr-3 text-slate-500 font-mono whitespace-nowrap tabular-nums">
                        {formatUtc(row.timestamp)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <SeverityBadge severity={row.severity} />
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{row.module}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{row.event_code}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 max-w-xs truncate" title={row.message}>
                        {row.message}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 tabular-nums">
                        {row.status_code != null ? (
                          <span className="font-mono font-semibold">{row.status_code}</span>
                        ) : (
                          '—'
                        )}
                        {row.duration_ms != null && (
                          <span className="text-[11px] text-slate-400 ml-1.5">
                            {row.duration_ms}ms
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {row.request_id || '—'}
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetail(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:border-orange-300 hover:text-orange-700 transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {items.map((row) => (
                <div
                  key={row.log_id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <SeverityBadge severity={row.severity} />
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      {formatUtc(row.timestamp)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {row.module} · <span className="font-mono text-slate-600">{row.event_code}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 break-words">{row.message}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                    <span className="text-[11px] font-mono text-slate-500 truncate">
                      {row.status_code != null ? `HTTP ${row.status_code}` : row.request_id || '—'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openDetail(row)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:text-orange-700 cursor-pointer shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" /> Details
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <AdminPagination
              page={page}
              totalPages={totalPages}
              total={total}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          </div>
        )}
      </DevOpsSectionCard>

      {/* Log Detail Drawer / Modal */}
      <AnimatePresence>
        {selected && (
          <div className="fixed inset-0 z-50 flex items-center justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelected(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
              aria-hidden="true"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Log entry details"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full max-w-lg h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col z-10"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <SeverityBadge severity={selected.severity} />
                    <span className="text-xs font-mono text-slate-500 truncate">{selected.log_id}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 mt-1 truncate">
                    {selected.event_code}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close log details"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {detailLoading && (
                  <div className="text-xs text-slate-400">Refreshing log details...</div>
                )}
                {detailError && (
                  <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {detailError}
                  </div>
                )}

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Sanitized Message
                  </div>
                  <p className="text-sm text-slate-800 mt-1 break-words leading-relaxed">
                    {selected.message}
                  </p>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">Timestamp (UTC)</dt>
                    <dd className="font-mono text-slate-800 mt-1 break-all">{formatUtc(selected.timestamp)}</dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">Module / Service</dt>
                    <dd className="font-semibold text-slate-800 mt-1">{selected.module}</dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">Request ID</dt>
                    <dd className="font-mono text-slate-800 mt-1 break-all">{selected.request_id || '—'}</dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">Environment</dt>
                    <dd className="font-semibold text-slate-800 mt-1">{selected.environment || '—'}</dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">HTTP Route</dt>
                    <dd className="font-mono text-slate-800 mt-1 break-all">
                      {selected.http_method || selected.route
                        ? `${selected.http_method || ''} ${selected.route || ''}`.trim()
                        : '—'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">Status Code</dt>
                    <dd className="font-mono font-semibold text-slate-800 mt-1">
                      {selected.status_code ?? '—'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">Duration</dt>
                    <dd className="font-mono text-slate-800 mt-1 tabular-nums">
                      {selected.duration_ms != null ? `${selected.duration_ms} ms` : '—'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">Related Incident ID</dt>
                    <dd className="font-mono text-slate-800 mt-1">{selected.incident_id || 'None'}</dd>
                  </div>
                </dl>

                {selected.error_details && (
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      Sanitized Error Details
                    </div>
                    <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
                      {JSON.stringify(selected.error_details, null, 2)}
                    </pre>
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">Sensitive values are automatically redacted.</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy JSON'}</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
