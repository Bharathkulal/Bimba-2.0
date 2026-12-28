import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Gauge,
  Activity,
  Database,
  AlertOctagon,
  Download,
  BarChart3,
} from 'lucide-react';
import {
  DevOpsDisabledAction,
  DevOpsSectionCard,
  DevOpsStatePanel,
  DevOpsSummaryCard,
  NotConnectedBadge,
} from '../components/DevOpsUI';

const TIME_RANGES = [
  { id: '1h', label: '1h' },
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
];

export default function DevOpsPerformance() {
  const outlet = useOutletContext() || {};
  const loading = Boolean(outlet.refreshing);
  const [timeRange, setTimeRange] = useState('24h');

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Performance</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track API response times, error rates, throughput, and database query latency.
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
            reason="Performance exports require connected telemetry metrics."
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard label="API P95 Latency" value="—" icon={Gauge} loading={loading} index={0} />
        <DevOpsSummaryCard label="Error Rate (5xx)" value="—" icon={AlertOctagon} loading={loading} index={1} />
        <DevOpsSummaryCard label="Request Throughput" value="—" icon={Activity} loading={loading} index={2} />
        <DevOpsSummaryCard label="DB Query Avg" value="—" icon={Database} loading={loading} index={3} />
      </div>

      {/* Chart Placeholders */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6">
        <DevOpsSectionCard
          title="API Latency Trend"
          subtitle={`Window: last ${timeRange}`}
          icon={BarChart3}
          headerRight={<NotConnectedBadge label="Not connected yet" />}
        >
          <DevOpsStatePanel
            state={loading ? 'loading' : 'empty'}
            icon={BarChart3}
            title="No latency metrics connected yet"
            description="Response-time charts (P50 / P95 / P99) will render here once live telemetry is connected."
          />
        </DevOpsSectionCard>

        <DevOpsSectionCard
          title="Error Rate & Throughput"
          subtitle={`Window: last ${timeRange}`}
          icon={Activity}
          headerRight={<NotConnectedBadge label="Not connected yet" />}
        >
          <DevOpsStatePanel
            state={loading ? 'loading' : 'empty'}
            icon={Activity}
            title="No throughput metrics connected yet"
            description="Request volume and HTTP error-rate charts will populate once telemetry streams are enabled."
          />
        </DevOpsSectionCard>
      </div>

      {/* Slowest Endpoints Table */}
      <DevOpsSectionCard
        title="Endpoint Latency Breakdown"
        subtitle="Top routes by latency and failure percentage"
        icon={Gauge}
        headerRight={<NotConnectedBadge label="Not connected yet" />}
      >
        <div className="hidden md:grid md:grid-cols-12 gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
          <div className="col-span-5">Endpoint</div>
          <div className="col-span-2">Requests</div>
          <div className="col-span-2">Avg / P95</div>
          <div className="col-span-3">Error Rate</div>
        </div>

        <DevOpsStatePanel
          state={loading ? 'loading' : 'empty'}
          icon={Gauge}
          title="Endpoint metrics are not connected yet"
          description="Per-route latency statistics will display here once monitoring collection is integrated."
        />
      </DevOpsSectionCard>
    </div>
  );
}
