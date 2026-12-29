import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Gauge,
  Activity,
  ShieldAlert,
  AlertOctagon,
  Download,
  BarChart3,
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

const TIME_RANGES = [
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
];

export default function DevOpsPerformance() {
  const outlet = useOutletContext() || {};
  const [timeRange, setTimeRange] = useState('24h');
  const [perfData, setPerfData] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [pRes, aRes] = await Promise.allSettled([
          adminApi.getDevOpsPerformanceSecurity(),
          adminApi.getDevOpsAnalytics(timeRange),
        ]);
        if (!active) return;
        setPerfData(pRes.status === 'fulfilled' ? pRes.value : null);
        setAnalytics(aRes.status === 'fulfilled' ? aRes.value : null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [timeRange, outlet.refreshTick]);

  const busy = Boolean(outlet.refreshing) || loading;
  const metrics = perfData?.metrics;
  const security = perfData?.security;
  const routes = metrics?.top_routes || [];
  const secEvents = [
    ...(security?.recent_runtime_events || []),
    ...(security?.recent_persisted_events || []),
  ].slice(0, 15);

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Performance</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track API response times, slow requests, error rates, and sanitized security events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Select performance time range"
            className="inline-flex items-center p-1 rounded-lg bg-white border border-slate-200"
          >
            {TIME_RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setTimeRange(r.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  timeRange === r.id
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <DevOpsDisabledAction
            icon={Download}
            label="Export Report"
            reason="Use Reports & Analytics for downloadable exports."
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard
          label="Avg Response Time"
          value={metrics ? `${metrics.latency_ms?.avg ?? 0}ms` : '—'}
          statusText={metrics ? `P95 ${metrics.latency_ms?.p95 ?? 0}ms` : 'Not connected yet'}
          icon={Gauge}
          loading={busy}
          index={0}
        />
        <DevOpsSummaryCard
          label="Slow Requests"
          value={metrics ? String(metrics.latency_ms?.slow_requests ?? 0) : '—'}
          statusText={metrics ? `Timeouts: ${metrics.timeout_count ?? 0}` : 'Not connected yet'}
          icon={Activity}
          loading={busy}
          index={1}
        />
        <DevOpsSummaryCard
          label="Error Rate (5xx)"
          value={metrics ? `${metrics.error_rate_pct ?? 0}%` : '—'}
          statusText={metrics ? `${metrics.status_counts?.['5xx'] ?? 0} errors` : 'Not connected yet'}
          icon={AlertOctagon}
          loading={busy}
          index={2}
        />
        <DevOpsSummaryCard
          label="Security Events"
          value={
            security
              ? String((security.runtime_event_count ?? 0) + (security.persisted_event_count ?? 0))
              : '—'
          }
          statusText={security ? 'Sanitized' : 'Not connected yet'}
          icon={ShieldAlert}
          loading={busy}
          index={3}
        />
      </div>

      {/* Historical Analytics & Security */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6">
        <DevOpsSectionCard
          title="Error & Alert Trends"
          subtitle={`Real stored records · Window: last ${timeRange}`}
          icon={BarChart3}
          headerRight={analytics ? <DevOpsStatusBadge status="healthy" label="Live" /> : <NotConnectedBadge label="Not connected yet" />}
        >
          {analytics?.error_trend?.length ? (
            <div className="space-y-2">
              {analytics.error_trend.slice(-10).map((b) => (
                <div key={b.bucket} className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-mono text-slate-600">{b.bucket}</span>
                  <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-orange-500"
                      style={{ width: `${Math.min(100, b.count * 12)}%` }}
                    />
                  </div>
                  <span className="font-semibold text-slate-800 tabular-nums w-8 text-right">{b.count}</span>
                </div>
              ))}
            </div>
          ) : (
            <DevOpsStatePanel
              state={busy ? 'loading' : 'empty'}
              icon={BarChart3}
              title={analytics ? `No warning/error events in last ${timeRange}` : 'No latency metrics connected yet'}
              description="Historical counts are computed exclusively from actual persisted DevOps logs and alerts."
              compact
            />
          )}
        </DevOpsSectionCard>

        <DevOpsSectionCard
          title="Recent Sanitized Security Events"
          subtitle="401/403/429 and suspicious request patterns (no tokens or payloads)"
          icon={ShieldAlert}
          headerRight={security ? <DevOpsStatusBadge status="healthy" label="Sanitized" /> : <NotConnectedBadge label="Not connected yet" />}
        >
          {secEvents.length > 0 ? (
            <div className="divide-y divide-slate-100 -my-2 max-h-72 overflow-y-auto">
              {secEvents.map((ev, idx) => (
                <div key={`${ev.request_id}-${idx}`} className="py-2.5 flex items-start justify-between gap-2 text-xs min-w-0">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate">
                      {ev.event_type} · {ev.method || ''} {ev.path || ''}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      HTTP {ev.status_code ?? '—'} · {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : '—'}
                    </div>
                  </div>
                  <DevOpsStatusBadge status={ev.severity || 'warning'} label={String(ev.status_code ?? 'warn')} />
                </div>
              ))}
            </div>
          ) : (
            <DevOpsStatePanel
              state={busy ? 'loading' : 'empty'}
              icon={ShieldAlert}
              title={security ? 'No security events recorded' : 'No security stream connected yet'}
              description="Unauthorized, forbidden, rate-limited, and suspicious path probes appear here once detected."
              compact
            />
          )}
        </DevOpsSectionCard>
      </div>

      {/* Endpoint Latency Breakdown */}
      <DevOpsSectionCard
        title="Endpoint Latency Breakdown"
        subtitle="Top routes by request count and average response time"
        icon={Gauge}
        headerRight={metrics ? <DevOpsStatusBadge status="healthy" label="Live" /> : <NotConnectedBadge label="Not connected yet" />}
      >
        {routes.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3">Endpoint</th>
                  <th className="py-2 pr-3">Requests</th>
                  <th className="py-2 pr-3">Avg / Max</th>
                  <th className="py-2">5xx Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {routes.map((r) => (
                  <tr key={r.route}>
                    <td className="py-2.5 pr-3 font-mono text-slate-800">{r.route}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-slate-700">{r.count}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-slate-700">
                      {r.avg_ms}ms / {r.max_ms}ms
                    </td>
                    <td className="py-2.5 tabular-nums text-slate-700">{r.errors_5xx}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <DevOpsStatePanel
            state={busy ? 'loading' : 'empty'}
            icon={Gauge}
            title="Endpoint metrics are not connected yet"
            description="Per-route latency statistics populate automatically as API traffic is processed."
          />
        )}
      </DevOpsSectionCard>
    </div>
  );
}
