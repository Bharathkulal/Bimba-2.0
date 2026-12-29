import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { HeartPulse, Play, Server, Sparkles } from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { DEVOPS_SERVICES } from '../devopsConfig';
import {
  DevOpsDisabledAction,
  DevOpsSectionCard,
  DevOpsStatePanel,
  DevOpsStatusBadge,
  NotConnectedBadge,
} from '../components/DevOpsUI';

export default function DevOpsHealth() {
  const outlet = useOutletContext() || {};
  const [aiHealth, setAiHealth] = useState(null);
  const [deployment, setDeployment] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [aiRes, depRes] = await Promise.allSettled([
          adminApi.getDevOpsAIHealth(),
          adminApi.getDevOpsDeploymentStatus(),
        ]);
        if (!active) return;
        setAiHealth(aiRes.status === 'fulfilled' ? aiRes.value : null);
        setDeployment(depRes.status === 'fulfilled' ? depRes.value : null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [outlet.refreshTick]);

  const busy = Boolean(outlet.refreshing) || loading;
  const svcMap = Object.fromEntries((deployment?.services || []).map((s) => [s.key, s]));

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Service Health</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Monitor availability, response latency, and readiness across core Bimba AI dependencies.
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          <DevOpsDisabledAction
            icon={Play}
            label="Run Health Probe"
            reason="Active external synthetic probes are disabled to avoid unnecessary AI/API costs."
          />
          <span className="text-[11px] text-slate-400">Metrics update passively from real requests</span>
        </div>
      </div>

      {/* Service Grid */}
      {busy ? (
        <DevOpsSectionCard title="Monitored Services" icon={Server}>
          <DevOpsStatePanel state="loading" compact />
        </DevOpsSectionCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {DEVOPS_SERVICES.map((svc) => {
            const live = svcMap[svc.key];
            return (
              <div
                key={svc.key}
                className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 truncate">{svc.name}</h3>
                      <p className="text-xs text-slate-500 truncate">{svc.category}</p>
                    </div>
                    <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                      <HeartPulse className="w-4 h-4" />
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">{svc.description}</p>
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-500">Status</span>
                    {live ? (
                      <DevOpsStatusBadge status={live.status} />
                    ) : (
                      <NotConnectedBadge label="Not connected yet" />
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">Latency</div>
                      <div className="text-xs font-semibold text-slate-700 mt-0.5 tabular-nums">
                        {live?.latency_ms != null ? `${live.latency_ms}ms` : '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">Uptime</div>
                      <div className="text-xs font-semibold text-slate-700 mt-0.5 tabular-nums">
                        {live?.uptime_seconds != null ? `${Math.round(live.uptime_seconds)}s` : '—'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">Checked</div>
                      <div className="text-xs font-semibold text-slate-700 mt-0.5">
                        {live?.last_checked_at
                          ? new Date(live.last_checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Phase 7: AI Provider Monitoring */}
      <DevOpsSectionCard
        title="AI Provider Reliability & Fallback Chain"
        subtitle={
          aiHealth
            ? `Order: ${(aiHealth.fallback_chain || []).join(' → ')} · Total requests: ${aiHealth.total_requests} · Fallbacks: ${aiHealth.fallback_count} · Timeouts: ${aiHealth.timeout_count}`
            : 'Gemini → Groq → OpenRouter availability, latency, and fallback counters'
        }
        icon={Sparkles}
        headerRight={
          aiHealth ? <DevOpsStatusBadge status={aiHealth.status} /> : <NotConnectedBadge label="Not connected yet" />
        }
      >
        {aiHealth?.providers?.length ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {aiHealth.providers.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      #{p.priority} {p.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{p.model}</div>
                  </div>
                  <DevOpsStatusBadge status={p.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-white border border-slate-100 p-2">
                    <div className="text-[10px] text-slate-400">Success / Fail</div>
                    <div className="font-semibold text-slate-800 tabular-nums">
                      {p.successes} / {p.failures}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-100 p-2">
                    <div className="text-[10px] text-slate-400">Avg Latency</div>
                    <div className="font-semibold text-slate-800 tabular-nums">
                      {p.avg_latency_ms != null ? `${p.avg_latency_ms}ms` : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-100 p-2">
                    <div className="text-[10px] text-slate-400">Timeouts</div>
                    <div className="font-semibold text-slate-800 tabular-nums">{p.timeouts}</div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-100 p-2">
                    <div className="text-[10px] text-slate-400">Success Rate</div>
                    <div className="font-semibold text-slate-800 tabular-nums">
                      {p.success_rate_pct != null ? `${p.success_rate_pct}%` : '—'}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 space-y-0.5">
                  <div className="truncate">
                    Last success: {p.last_success_at ? new Date(p.last_success_at).toLocaleString() : 'None yet'}
                  </div>
                  <div className="truncate">
                    Last failure: {p.last_failure_at ? new Date(p.last_failure_at).toLocaleString() : 'None'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <DevOpsStatePanel
            state={busy ? 'loading' : 'empty'}
            icon={Sparkles}
            title="No AI provider metrics connected yet"
            description="Provider reliability, latency, and fallback counts appear automatically as requests flow through the AI Gateway."
            compact
          />
        )}
      </DevOpsSectionCard>
    </div>
  );
}
