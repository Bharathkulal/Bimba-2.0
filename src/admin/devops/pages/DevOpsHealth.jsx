import React from 'react';
import { useOutletContext } from 'react-router-dom';
import { HeartPulse, Play, Server } from 'lucide-react';
import { DEVOPS_SERVICES } from '../devopsConfig';
import {
  DevOpsDisabledAction,
  DevOpsSectionCard,
  DevOpsStatePanel,
  NotConnectedBadge,
} from '../components/DevOpsUI';

export default function DevOpsHealth() {
  const outlet = useOutletContext() || {};
  const loading = Boolean(outlet.refreshing);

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
            reason="Live probing will be connected in the backend integration phase."
          />
          <span className="text-[11px] text-slate-400">Available once probe API is connected</span>
        </div>
      </div>

      {/* Service Grid */}
      {loading ? (
        <DevOpsSectionCard title="Monitored Services" icon={Server}>
          <DevOpsStatePanel state="loading" compact />
        </DevOpsSectionCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {DEVOPS_SERVICES.map((svc) => (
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
                  <NotConnectedBadge label="Not connected yet" />
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Latency</div>
                    <div className="text-xs font-semibold text-slate-700 mt-0.5 tabular-nums">—</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Uptime</div>
                    <div className="text-xs font-semibold text-slate-700 mt-0.5 tabular-nums">—</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-100 py-2 px-1">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Checked</div>
                    <div className="text-xs font-semibold text-slate-700 mt-0.5">—</div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Probe History */}
      <DevOpsSectionCard
        title="Health Check History"
        subtitle="Recent automated liveness and readiness probe snapshots"
        icon={HeartPulse}
        headerRight={<NotConnectedBadge label="Not connected yet" />}
      >
        <DevOpsStatePanel
          state={loading ? 'loading' : 'empty'}
          icon={HeartPulse}
          title="No health check history connected yet"
          description="Historical uptime timelines will appear once scheduled monitoring feeds are connected."
          compact
        />
      </DevOpsSectionCard>
    </div>
  );
}
