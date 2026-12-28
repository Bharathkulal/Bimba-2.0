import React from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  HeartPulse,
  AlertTriangle,
  BellRing,
  Rocket,
  ArrowRight,
  MessageSquareText,
  Server,
} from 'lucide-react';
import { DEVOPS_SERVICES } from '../devopsConfig';
import {
  DevOpsSectionCard,
  DevOpsStatePanel,
  DevOpsSummaryCard,
  NotConnectedBadge,
} from '../components/DevOpsUI';

export default function DevOpsOverview() {
  const outlet = useOutletContext() || {};
  const loading = Boolean(outlet.refreshing);

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevOpsSummaryCard
          label="System Health"
          value="—"
          statusText="Not connected yet"
          description="Live service ping status will appear here once health monitoring is linked."
          icon={HeartPulse}
          loading={loading}
          index={0}
        />
        <DevOpsSummaryCard
          label="Open Incidents"
          value="—"
          statusText="Not connected yet"
          description="Active and investigating incidents will appear here once tracking is linked."
          icon={AlertTriangle}
          loading={loading}
          index={1}
        />
        <DevOpsSummaryCard
          label="Unread Alerts"
          value="—"
          statusText="Not connected yet"
          description="Automated failure and threshold alerts will appear here once connected."
          icon={BellRing}
          loading={loading}
          index={2}
        />
        <DevOpsSummaryCard
          label="Latest Deployment"
          value="—"
          statusText="Not connected yet"
          description="Recent CI/CD deployment status across Vercel and Render will appear here."
          icon={Rocket}
          loading={loading}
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
          {loading ? (
            <DevOpsStatePanel state="loading" compact />
          ) : (
            <div className="divide-y divide-slate-100 -my-2">
              {DEVOPS_SERVICES.map((svc) => (
                <div
                  key={svc.key}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{svc.name}</div>
                    <div className="text-xs text-slate-500 truncate">{svc.category}</div>
                  </div>
                  <NotConnectedBadge label="Not connected yet" />
                </div>
              ))}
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
          <DevOpsStatePanel
            state={loading ? 'loading' : 'empty'}
            icon={BellRing}
            title="No messages connected yet"
            description="Alerts and operational messages will display here once notification feeds are connected."
            compact
          />
        </DevOpsSectionCard>

        {/* Recent Incidents */}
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
          <DevOpsStatePanel
            state={loading ? 'loading' : 'empty'}
            icon={AlertTriangle}
            title="No incidents connected yet"
            description="Incident records will appear here once incident tracking integration is enabled."
            compact
          />
        </DevOpsSectionCard>

        {/* Recent Deployment Activity */}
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
          <DevOpsStatePanel
            state={loading ? 'loading' : 'empty'}
            icon={Rocket}
            title="No deployments connected yet"
            description="Build, preview, and production deployment events will appear here once CI/CD hooks are connected."
            compact
          />
        </DevOpsSectionCard>
      </div>
    </div>
  );
}
