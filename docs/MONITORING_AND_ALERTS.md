# Bimba AI 2.0 — Monitoring, Logging & Alerting Guide

Zero-cost production observability built into the existing FastAPI + React + GitHub Actions stack (no paid infrastructure required).

---

## 1. Backend Health & Metrics Endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /health/live` (`/api/v1/health/live`) | Public | Fast zero-DB liveness probe (`200 { "status": "alive", "uptime_seconds": ... }`). |
| `GET /health/ready` (`/api/v1/health/ready`) | Public | Strict readiness probe (`200` when MongoDB Atlas responds to `ping`, `503` when unreachable). |
| `GET /health` (`/api/v1/health`) | Public | Full health check: DB status, boolean service readiness, `uptime_seconds`, and `error_summary` (`total_5xx`, `error_rate_pct`, `alert_level`). |
| `GET /api/admin/monitoring/metrics` | Admin JWT | Live bounded metrics: total requests, 2xx/4xx/5xx counts, error rate, `avg` / `p95` / `max` latency, slow requests (`>= 2000ms`), top 15 routes, and last 25 sanitized error events. |

### Structured JSON Logging & Secret Redaction
- Implemented in [`backend/app/core/observability.py`](../backend/app/core/observability.py).
- **Production (`ENVIRONMENT=production`):** emits single-line structured JSON (`timestamp`, `level`, `logger`, `message`, `request_id`, `method`, `path`, `status_code`, `duration_ms`, `event`).
- **Correlation:** Every response returns **`X-Request-ID`** and **`X-Process-Time-Ms`**; unhandled `500` responses include `request_id` without exposing stack traces.
- **Automatic redaction:** Strips `mongodb://` / `mongodb+srv://` URIs, `Bearer` tokens, `password`/`secret`/`token`/`api_key` assignments, and Gemini/Groq/OpenRouter API keys before logs are written.
- **Optional free-tier Sentry:** `SENTRY_DSN` is reserved in `Settings` and `backend/.env.example` (completely inert when unset).

---

## 2. Frontend Monitoring & Crash Resilience

- **Runtime & performance telemetry:** [`src/utils/monitoring.js`](../src/utils/monitoring.js) captures `window` errors, unhandled promise rejections, failed API calls (sanitized paths, no query tokens/bodies), and `PerformanceNavigationTiming` metrics (`ttfb_ms`, `dom_content_loaded_ms`, `load_complete_ms`) in a bounded ring buffer (`30` events).
- **Optional beacon sink:** Set `VITE_MONITORING_ENDPOINT` only if you connect a free collector; otherwise zero outbound network calls are made.
- **React Error Boundary:** [`src/components/common/ErrorBoundary.jsx`](../src/components/common/ErrorBoundary.jsx) wraps `<App />` in `src/main.jsx` so runtime crashes show a calm recovery screen instead of a blank page.

---

## 3. Uptime & Deployment Monitoring (Free)

- [`.github/workflows/uptime-monitor.yml`](../.github/workflows/uptime-monitor.yml) runs every **30 minutes** (and on manual dispatch):
  1. Probes Vercel routes `/`, `/login`, `/placement`, `/admin` for `HTTP 200`.
  2. Probes Render `/api/v1/health` (with 3 retries for free-tier cold starts) requiring `"status": "healthy"` and `"database": "connected"`.
  3. Probes `/api/platform/status` for `HTTP 200`.
  4. Checks `/docs` exposure (informational notice until Phase 2 hardening is merged to `main`).
  5. Lists the last 8 CI/CD workflow runs and flags failures in `$GITHUB_STEP_SUMMARY`.

### Alert Notifications (Zero Cost)
- **Built-in Email Alerts:** GitHub automatically emails the repository owner whenever `Uptime & Deployment Monitor`, `Frontend CI`, `Backend CI`, or deploy workflows fail.
- **Optional Instant Alerts (Discord / Slack / ntfy.sh free tier):** Add secret **`ALERT_WEBHOOK_URL`** in **GitHub → Settings → Secrets and variables → Actions** to receive instant JSON webhook alerts on downtime.
- **Alert Level Thresholds (Backend `/api/admin/monitoring/metrics`):**
  - `ok`: Normal operation
  - `warning`: `>= 3` `5xx` errors OR (`>= 10` requests and `>= 5%` `5xx` rate)
  - `critical`: `>= 5` `5xx` errors AND `>= 10%` `5xx` rate

*(Tip: Because Render's free tier spins down after ~15 min inactivity, scheduled 30-min checks also verify cold-start recovery. For 5-minute external checks, free tiers of UptimeRobot or Better Stack can point straight at `/api/v1/health/ready` and `https://bimba-2-0.vercel.app/`.)*
