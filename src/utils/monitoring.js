/**
 * src/utils/monitoring.js
 * -----------------------
 * Lightweight, zero-dependency frontend observability for Bimba AI 2.0.
 * Captures runtime errors, unhandled promise rejections, failed API calls,
 * and navigation performance timings into a bounded sanitized ring buffer.
 *
 * Never stores passwords, JWT tokens, request bodies, or query secrets.
 */

const MAX_EVENTS = 30;
const _events = [];
let _initialized = false;

function sanitizeUrlPath(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return 'unknown';
  try {
    const parsed = new URL(rawUrl, typeof window !== 'undefined' ? window.location.origin : 'https://local.invalid');
    return `${parsed.origin === 'https://local.invalid' ? '' : parsed.origin}${parsed.pathname}`;
  } catch {
    return rawUrl.split('?')[0].slice(0, 120);
  }
}

function redactText(val) {
  if (!val) return '';
  return String(val)
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s'"`]+/gi, 'mongodb://[REDACTED]')
    .replace(/((?:password|secret|token|api_?key)\s*[=:]\s*)[^\s&,;]+/gi, '$1[REDACTED]')
    .slice(0, 300);
}

function pushEvent(event) {
  const safeEvent = {
    ...event,
    timestamp: new Date().toISOString(),
  };
  _events.unshift(safeEvent);
  if (_events.length > MAX_EVENTS) {
    _events.length = MAX_EVENTS;
  }

  // Optional zero-cost external webhook endpoint (inert when unset)
  const endpoint = (import.meta.env?.VITE_MONITORING_ENDPOINT || '').trim();
  if (endpoint && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([JSON.stringify(safeEvent)], { type: 'application/json' });
      navigator.sendBeacon(endpoint, blob);
    } catch {
      // Never break user flow because telemetry failed
    }
  }
  return safeEvent;
}

export function recordRuntimeError(error, source = 'runtime') {
  const message = redactText(error?.message || String(error || 'Unknown runtime error'));
  const type = redactText(error?.name || 'Error');
  return pushEvent({
    category: 'runtime_error',
    source,
    type,
    message,
  });
}

export function recordApiFailure({ url, method = 'GET', status = 0, durationMs = null, requestId = '' }) {
  return pushEvent({
    category: 'api_failure',
    method: String(method || 'GET').toUpperCase(),
    path: sanitizeUrlPath(url),
    status: Number(status || 0),
    duration_ms: typeof durationMs === 'number' ? Math.round(durationMs) : null,
    request_id: requestId ? String(requestId).slice(0, 64) : '',
  });
}

export function collectPerformanceMetrics() {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
    return null;
  }
  const navEntries = performance.getEntriesByType('navigation');
  const nav = navEntries && navEntries[0];
  if (!nav) return null;
  return {
    ttfb_ms: Math.round(Math.max(0, nav.responseStart - nav.requestStart)),
    dom_content_loaded_ms: Math.round(Math.max(0, nav.domContentLoadedEventEnd - nav.startTime)),
    load_complete_ms: Math.round(Math.max(0, nav.loadEventEnd - nav.startTime)),
  };
}

export function getMonitoringEvents() {
  return [..._events];
}

export function clearMonitoringEvents() {
  _events.length = 0;
}

export function initFrontendMonitoring() {
  if (_initialized || typeof window === 'undefined') return;
  _initialized = true;

  window.addEventListener('error', (event) => {
    recordRuntimeError(event.error || event.message, 'window_error');
  });

  window.addEventListener('unhandledrejection', (event) => {
    recordRuntimeError(event.reason, 'unhandled_rejection');
  });

  window.addEventListener(
    'load',
    () => {
      const perf = collectPerformanceMetrics();
      if (perf) {
        pushEvent({
          category: 'page_performance',
          path: window.location.pathname,
          ...perf,
        });
      }
    },
    { once: true }
  );
}
