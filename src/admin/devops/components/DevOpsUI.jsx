import React from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Inbox, PlugZap } from 'lucide-react';

export function NotConnectedBadge({ label = 'Not connected yet' }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

export function DevOpsSummaryCard({
  label,
  value = '—',
  statusText = 'Not connected yet',
  description = '',
  icon: Icon,
  loading = false,
  index = 0,
}) {
  if (loading) {
    return (
      <div
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 animate-pulse min-w-0"
        aria-hidden="true"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="h-3.5 w-24 rounded bg-slate-200" />
          <div className="w-9 h-9 rounded-lg bg-slate-100 shrink-0" />
        </div>
        <div className="h-7 w-20 rounded bg-slate-200 mt-4" />
        <div className="h-3 w-32 rounded bg-slate-100 mt-3" />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: Math.min(index * 0.04, 0.2), ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -2 }}
      className="bg-white border border-slate-200 hover:border-orange-200 rounded-xl p-4 sm:p-5 transition-colors duration-200 flex flex-col justify-between min-w-0"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-slate-500 leading-snug">{label}</span>
        <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
          {Icon && <Icon className="w-[18px] h-[18px]" />}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
        <span className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums">
          {value}
        </span>
        <NotConnectedBadge label={statusText} />
      </div>

      {description && (
        <p className="mt-2.5 text-[11px] text-slate-400 leading-relaxed">{description}</p>
      )}
    </motion.div>
  );
}

export function DevOpsSectionCard({
  title,
  subtitle = '',
  icon: Icon,
  headerRight = null,
  children,
  className = '',
}) {
  return (
    <section
      className={`bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0 ${className}`}
    >
      <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex flex-wrap items-start sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          {Icon && (
            <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 leading-snug">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 leading-snug">{subtitle}</p>}
          </div>
        </div>
        {headerRight && <div className="flex items-center gap-2 shrink-0">{headerRight}</div>}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function DevOpsStatePanel({
  state = 'empty', // 'loading' | 'error' | 'empty'
  title = 'Not connected yet',
  description = 'This DevOps data source will populate once backend telemetry integration is enabled.',
  icon: Icon = PlugZap,
  compact = false,
  onRetry = null,
}) {
  if (state === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`space-y-3 animate-pulse ${compact ? 'py-4' : 'py-8'}`}
      >
        <div className="h-4 w-40 rounded bg-slate-200 mx-auto" />
        <div className="h-3 w-64 max-w-full rounded bg-slate-100 mx-auto" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="h-10 rounded-lg bg-slate-100" />
          <div className="h-10 rounded-lg bg-slate-100" />
          <div className="h-10 rounded-lg bg-slate-100" />
        </div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div
        role="alert"
        className={`flex flex-col items-center justify-center text-center ${
          compact ? 'py-6 px-3' : 'py-10 px-4'
        }`}
      >
        <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-3">
          <AlertCircle className="w-5 h-5" />
        </div>
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        <p className="text-xs text-slate-500 mt-1 max-w-md">{description}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
          >
            Try Again
          </button>
        )}
      </div>
    );
  }

  const EmptyIcon = Icon || Inbox;
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-6 px-3' : 'py-10 px-4'
      }`}
    >
      <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
        <EmptyIcon className="w-5 h-5" />
      </div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="text-xs text-slate-500 mt-1 max-w-md leading-relaxed">{description}</p>
    </div>
  );
}

export function DevOpsDisabledAction({ icon: Icon, label, reason }) {
  return (
    <button
      type="button"
      disabled
      title={reason}
      aria-label={`${label} (unavailable: ${reason})`}
      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-400 cursor-not-allowed whitespace-nowrap shrink-0"
    >
      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
      <span>{label}</span>
    </button>
  );
}
