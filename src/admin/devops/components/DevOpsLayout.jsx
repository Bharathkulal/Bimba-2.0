import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { RefreshCw, Info } from 'lucide-react';
import { DEVOPS_TABS } from '../devopsConfig';

export default function DevOpsLayout() {
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleRefresh = useCallback(() => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshNonce((n) => n + 1);
    timerRef.current = setTimeout(() => {
      setRefreshing(false);
      setLastRefreshedAt(new Date());
    }, 350);
  }, [refreshing]);

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0 w-full">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900">
            DevOps Center
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitor platform health, errors and deployments.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
          {lastRefreshedAt && (
            <span className="text-[11px] text-slate-400 tabular-nums hidden sm:inline">
              Refreshed {lastRefreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Honest Integration Notice */}
      <div
        role="note"
        className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-600"
      >
        <Info className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <span className="font-semibold text-slate-800">Phase 2 Active:</span>{' '}
          <strong>System Logs</strong> is connected to real backend structured logs (updates on manual refresh; live streaming is not enabled). Other DevOps tabs remain in UI-only mode until later phases.
        </p>
      </div>

      {/* Accessible Scrollable Internal Navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 min-w-0 max-w-full">
        <nav
          aria-label="DevOps Center Navigation"
          className="flex items-center gap-1 overflow-x-auto pb-0.5 scroll-smooth"
        >
          {DEVOPS_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                    isActive
                      ? 'bg-orange-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400'
                      }`}
                    />
                    <span>{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Active DevOps Module Content */}
      <div className="min-w-0">
        <Outlet context={{ refreshing, lastRefreshedAt, refreshNonce, onRefresh: handleRefresh }} />
      </div>
    </div>
  );
}
