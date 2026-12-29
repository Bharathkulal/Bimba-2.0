import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Rocket,
  GitBranch,
  Globe,
  Server,
  Play,
  CheckCircle2,
  ShieldCheck,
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

export default function DevOpsDeployments() {
  const outlet = useOutletContext() || {};
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await adminApi.getDevOpsDeploymentStatus();
        if (active) setData(res || null);
      } catch {
        if (active) setData(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [outlet.refreshTick]);

  const busy = Boolean(outlet.refreshing) || loading;
  const services = data?.services || [];
  const backendSvc = services.find((s) => s.key === 'backend');
  const frontendSvc = services.find((s) => s.key === 'frontend');

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">CI/CD & Deployments</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Runtime version metadata, dependency readiness, and safe manual rollback procedure.
          </p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          <DevOpsDisabledAction
            icon={Play}
            label="Trigger Deployment"
            reason="Manual deployment triggers require authenticated Vercel/Render API integration."
          />
          <span className="text-[11px] text-slate-400">Rollbacks and deploys remain manual by policy</span>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard
          label="Frontend (Vercel)"
          value={frontendSvc?.status === 'not_connected' || !frontendSvc ? '—' : frontendSvc.status}
          statusText="Not connected yet"
          icon={Globe}
          loading={busy}
          index={0}
        />
        <DevOpsSummaryCard
          label="Backend (Render)"
          value={backendSvc ? backendSvc.version || '2.0.0' : '—'}
          statusText={backendSvc ? backendSvc.status : 'Not connected yet'}
          icon={Server}
          loading={busy}
          index={1}
        />
        <DevOpsSummaryCard
          label="Commit Identifier"
          value={data?.commit_sha ? data.commit_sha.slice(0, 7) : '—'}
          statusText={data?.metadata_available ? data.environment : 'Unavailable'}
          icon={GitBranch}
          loading={busy}
          index={2}
        />
        <DevOpsSummaryCard
          label="Environment"
          value={data?.environment ? data.environment.toUpperCase() : '—'}
          statusText={data ? 'Live' : 'Not connected yet'}
          icon={CheckCircle2}
          loading={busy}
          index={3}
        />
      </div>

      {/* Limitations Notice */}
      {data?.limitations?.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 space-y-1">
          <div className="font-semibold">Metadata & platform visibility notes</div>
          <ul className="list-disc pl-4 space-y-0.5">
            {data.limitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Service Deployment Matrix */}
      <DevOpsSectionCard
        title="Deployment Status"
        subtitle="Current runtime status across connected backend services"
        icon={Rocket}
        headerRight={data ? <DevOpsStatusBadge status="healthy" label="Connected" /> : <NotConnectedBadge label="Not connected yet" />}
      >
        {services.length > 0 ? (
          <div className="divide-y divide-slate-100 -my-2">
            {services.map((svc) => (
              <div
                key={svc.key}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">{svc.name}</div>
                  <div className="text-xs text-slate-500">
                    Env: {svc.environment}
                    {svc.version ? ` · Version: ${svc.version}` : ''}
                    {svc.commit ? ` · Commit: ${svc.commit.slice(0, 7)}` : ''}
                  </div>
                </div>
                <DevOpsStatusBadge status={svc.status} />
              </div>
            ))}
          </div>
        ) : (
          <DevOpsStatePanel
            state={busy ? 'loading' : 'empty'}
            icon={Rocket}
            title="CI/CD feed is not connected yet"
            description="External Vercel and Render deployment APIs are not connected. Available runtime metadata displays here once fetched."
          />
        )}
      </DevOpsSectionCard>

      {/* Manual Rollback Guide */}
      <DevOpsSectionCard
        title="Manual Rollback Procedure"
        subtitle="Controlled rollback checklist — automated production reverts are intentionally disabled"
        icon={ShieldCheck}
      >
        <ol className="space-y-2.5 text-xs text-slate-700">
          {(
            data?.rollback_procedure || [
              { step: 1, title: 'Identify the failing deployment', detail: 'Confirm the failing commit and error in Render or Vercel logs.' },
              { step: 2, title: 'Verify the previous stable version', detail: 'Locate the last known-good Ready/Live deployment.' },
              { step: 3, title: 'Initiate rollback through the hosting platform', detail: 'Use Render Rollback or Vercel Instant Rollback manually.' },
              { step: 4, title: 'Verify backend and frontend health', detail: 'Check /api/v1/health and the deployed frontend login page.' },
              { step: 5, title: 'Confirm critical application functionality', detail: 'Spot-check auth, resume parsing, ATS, and job matching.' },
            ]
          ).map((item) => (
            <li key={item.step} className="flex items-start gap-3 rounded-lg bg-slate-50 border border-slate-100 p-3">
              <span className="w-6 h-6 rounded-full bg-orange-100 text-orange-700 font-bold flex items-center justify-center shrink-0">
                {item.step}
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">{item.title}</div>
                <div className="text-slate-500 mt-0.5">{item.detail}</div>
              </div>
            </li>
          ))}
        </ol>
      </DevOpsSectionCard>
    </div>
  );
}
