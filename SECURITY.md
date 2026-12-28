# Security Policy — Bimba AI 2.0

## Supported Versions

| Branch / Deployment | Supported |
|---|---|
| `main` (Production — Vercel & Render) | Yes |
| Feature / PR branches | Best effort |

## Reporting a Vulnerability

If you discover a security issue in Bimba AI 2.0, **do not** open a public GitHub issue with sensitive details, credentials, or exploit payloads.

Instead, report it privately to the repository maintainer (**Bharath Kulal**) via GitHub private vulnerability reporting or direct institutional contact, including:
- Affected URL, route, or file path
- Steps to reproduce safely (no destructive actions on production data)
- Potential impact and suggested remediation

## Implemented Security Controls

- **Authentication & Sessions:** bcrypt password hashing, signed JWTs (`PyJWT`), real MongoDB session tracking (`db.user_sessions` with `jti` revocation), failed-login lockout, and role-based access control (`student`, `placement_officer`, `admin`).
- **Production Hardening:** Safe-by-default `ENVIRONMENT=production`, `DEBUG=False`, `ENABLE_TEST_ACCOUNTS=False`; public `/docs`, `/redoc`, and `/openapi.json` disabled in production; testing credential UI stripped from production frontend bundles.
- **Browser & API Protections:** `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, strict `Content-Security-Policy` (`vercel.json` & `docker/nginx.conf`), rich-text HTML sanitization (`sanitizeRichHtml`), and external URL protocol validation (`safeExternalUrl`).
- **Log & AI Safety:** Automatic secret redaction (`mongodb://`, `Bearer` JWTs, passwords, API keys, GitHub/AWS/Render hook tokens) before logs, telemetry, or AI-assisted error triage prompts.
- **Supply Chain & CI/CD:** GitHub Actions secret scanning (`Gitleaks`), dependency auditing (`npm audit`, `pip-audit`), container image scanning (`Trivy`), Dependabot weekly updates, and GitHub `production` environment approval gates.

## Ongoing Operational Reminders
- Rotate MongoDB Atlas, JWT, and AI/Cloudinary credentials immediately if ever exposed.
- Keep database users scoped to least privilege (`readWrite` on `bimba_ai` only).
- Never commit `.env` or `backend/.env` files.
