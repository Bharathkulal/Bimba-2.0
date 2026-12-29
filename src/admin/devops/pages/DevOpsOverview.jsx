import React, { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  HeartPulse,
  AlertTriangle,
  BellRing,
  Rocket,
  ArrowRight,
  MessageSquareText,
  Server,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { DEVOPS_SERVICES } from '../devopsConfig';
import {
  DevOpsSectionCard,
  DevOpsStatePanel,
  DevOpsStatusBadge,
  DevOpsSummaryCard,
  NotConnectedBadge,
} from '../components/DevOpsUI';

const RANGES = ['24h', '7d', '30d'];

export default function DevOpsOverview() {
  const outlet = useOutletContext() || {};
  const [range, setRange] = useState('24h');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadOverview = useCallback(async (selectedRange) => {
    setLoading(true);
    try {
      const res = await adminApi.getDevOpsOverview(selectedRange);
      setData(res || null);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await adminApi.getDevOpsOverview(range);
        if (active) setData(res || null);
      } catch {
        if (active) setData(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [range, outlet.refreshTick]);

  const busy = Boolean(outlet.refreshing) || loading;
  const services = data?.deployment?.services || [];
  const serviceMap = Object.fromEntries(services.map((s) => [s.key, s]));
  const aiHealth = data?.ai_health;
  const recentAlerts = data?.deployment?.recent_deployment_alerts || [];
  const analytics = data?.analytics;

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      {/* Time-range strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {data?.checked_at
            ? `Consolidated snapshot · Last checked ${new Date(data.checked_at).toLocaleTimeString()}`
            : 'Real-time overview populates when connected to backend monitoring endpoints.'}
        </p>
        <div
          role="group"
          aria-label="Analytics time range"
          className="inline-flex items-center p-1 rounded-lg bg-white border border-slate-200"
        >
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRange(r);
                loadOverview(r);
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                range === r ? 'bg-orange-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard
          label="System Health"
          value={data ? (data.system_health === 'healthy' ? 'Healthy' : 'Degraded') : '—'}
          statusText={data ? (data.system_health === 'healthy' ? 'Live' : 'Attention') : 'Not connected yet'}
          description="Live service ping status across backend, database, and AI gateway."
          icon={HeartPulse}
          loading={busy}
          index={0}
        />
        <DevOpsSummaryCard
          label="Open Incidents"
          value={data ? String(data.incidents?.open ?? 0) : '—'}
          statusText={data ? `${data.incidents?.manual_review ?? 0} review` : 'Not connected yet'}
          description="Active grouped diagnostics and incidents requiring review."
          icon={AlertTriangle}
          loading={busy}
          index={1}
        />
        <DevOpsSummaryCard
          label="Unread Alerts"
          value={data ? String(data.alerts?.unread_count ?? 0) : '—'}
          statusText={data ? `${data.alerts?.active_count ?? 0} active` : 'Not connected yet'}
          description="Automated failure, threshold, and recovery alerts."
          icon={BellRing}
          loading={busy}
          index={2}
        />
        <DevOpsSummaryCard
          label="Latest Deployment"
          value={data?.deployment?.commit_sha ? data.deployment.commit_sha.slice(0, 7) : '—'}
          statusText={
            data?.deployment?.metadata_available ? data.deployment.environment : 'Not connected yet'
          }
          description="Runtime version metadata where exposed by the hosting platform."
          icon={Rocket}
          loading={busy}
          index={3}
        />
      </div>

      {/* Main Overview Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
        {/* Service Health */}
        <DevOpsSectionCard
          title="Service Health"
          subtitle="Core Bimba AI infrastructure services"
          icon={Server}
          className="xl:col-span-7"
          headerRight={
            <Link
              to="/admin/devops/health"
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 transition whitespace-nowrap"
            >
              View details <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {busy ? (
            <DevOpsStatePanel state="loading" compact />
          ) : (
            <div className="divide-y divide-slate-100 -my-2">
              {DEVOPS_SERVICES.map((svc) => {
                const live = serviceMap[svc.key];
                return (
                  <div
                    key={svc.key}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{svc.name}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {live?.latency_ms != null ? `${svc.category} · ${live.latency_ms}ms` : svc.category}
                      </div>
                    </div>
                    {live ? (
                      <DevOpsStatusBadge status={live.status} />
                    ) : (
                      <NotConnectedBadge label="Not connected yet" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </DevOpsSectionCard>

        {/* Recent DevOps Messages */}
        <DevOpsSectionCard
          title="Recent DevOps Messages"
          subtitle="Latest alerts and automated notifications"
          icon={MessageSquareText}
          className="xl:col-span-5"
          headerRight={
            <Link
              to="/admin/devops/alerts"
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 transition whitespace-nowrap"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {recentAlerts.length > 0 ? (
            <div className="divide-y divide-slate-100 -my-2">
              {recentAlerts.slice(0, 5).map((alt) => (
                <div key={alt.id} className="py-2.5 flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{alt.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {alt.service} · {new Date(alt.last_seen_at).toLocaleString()}
                    </div>
                  </div>
                  <DevOpsStatusBadge status={alt.severity} label={alt.severity} />
                </div>
              ))}
            </div>
          ) : (
            <DevOpsStatePanel
              state={busy ? 'loading' : 'empty'}
              icon={BellRing}
              title={data ? 'No recent alerts' : 'No messages connected yet'}
              description="Alerts and operational messages will display here once notification feeds are connected."
              compact
            />
          )}
        </DevOpsSectionCard>

        {/* Recent Incidents & AI Summary */}
        <DevOpsSectionCard
          title="Recent Incidents"
          subtitle="Platform outages, degradations, and follow-ups"
          icon={AlertTriangle}
          className="xl:col-span-6"
          headerRight={
            <Link
              to="/admin/devops/incidents"
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 transition whitespace-nowrap"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {data ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">Open</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">{data.incidents?.open ?? 0}</div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">Resolved</div>
                <div className="text-xl font-bold text-emerald-700 tabular-nums mt-1">{data.incidents?.resolved ?? 0}</div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">Manual Review</div>
                <div className="text-xl font-bold text-amber-700 tabular-nums mt-1">{data.incidents?.manual_review ?? 0}</div>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">Security Events</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-1 flex items-center gap-1">
                  <ShieldAlert className="w-4 h-4 text-orange-600" />
                  {data.security_event_count ?? 0}
                </div>
              </div>
            </div>
          ) : (
            <DevOpsStatePanel
              state={busy ? 'loading' : 'empty'}
              icon={AlertTriangle}
              title="No incidents connected yet"
              description="Incident records will appear here once incident tracking integration is enabled."
              compact
            />
          )}
        </DevOpsSectionCard>

        {/* Recent Deployment Activity & AI Gateway */}
        <DevOpsSectionCard
          title="Recent Deployment Activity"
          subtitle="Latest CI/CD workflow and hosting events"
          icon={Rocket}
          className="xl:col-span-6"
          headerRight={
            <Link
              to="/admin/devops/deployments"
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 transition whitespace-nowrap"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {aiHealth ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-100 p-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-orange-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">AI Fallback Chain</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {(aiHealth.fallback_chain || []).join(' → ')} · {aiHealth.fallback_count ?? 0} fallbacks
                    </div>
                  </div>
                </div>
                <DevOpsStatusBadge status={aiHealth.status} />
              </div>
              <div className="text-[11px] text-slate-500 leading-relaxed">
                {analytics?.has_historical_data
                  ? `Range (${range}): ${analytics.logs?.total ?? 0} logs · ${analytics.ai_requests?.total ?? 0} AI calls · ${analytics.alerts?.total ?? 0} alerts`
                  : `No historical DevOps records logged in the last ${range}.`}
              </div>
              {data?.deployment?.limitations?.[0] && (
                <p className="text-[11px] text-slate-400">{data.deployment.limitations[0]}</p>
              )}
            </div>
          ) : (
            <DevOpsStatePanel
              state={busy ? 'loading' : 'empty'}
              icon={Rocket}
              title="No deployments connected yet"
              description="Build, preview, and production deployment events will appear here once CI/CD hooks are connected."
              compact
            />
          )}
        </DevOpsSectionCard>
      </div>
    </div>
  );
}
