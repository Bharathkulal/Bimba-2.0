# Bimba AI 2.0 — CI/CD Integration, Cutover & Rollback Runbook

This guide describes how to safely move **Vercel** (`bimba-2-0`) and **Render** (`Bimba AI backend`) to **CI-gated, approval-protected deployments** without breaking live traffic, exposing secrets, or causing duplicate deployments.

> **Important:** Current production auto-deployments remain **untouched** until you explicitly complete the safe cutover checklist below.

---

## 1. Workflow Overview

| Workflow | Purpose | Trigger | Protection |
|---|---|---|---|
| [`.github/workflows/frontend-ci.yml`](../.github/workflows/frontend-ci.yml) | Vitest (`35+` tests), `npm run build`, `vercel.json` check, bundle test-UI scan | `push`/`pull_request` on `main`, `develop`, `ci/**` | Read-only, path-filtered, cancels stale runs |
| [`.github/workflows/backend-ci.yml`](../.github/workflows/backend-ci.yml) | Python `3.11`, `compileall`, security default assertions, `pytest` (`48` tests) | `push`/`pull_request` on `main`, `develop`, `ci/**` | Isolated non-Atlas DB, ephemeral masked JWT secret |
| [`.github/workflows/deploy-frontend.yml`](../.github/workflows/deploy-frontend.yml) | Re-runs frontend tests/build, then deploys prebuilt bundle via Vercel CLI | Manual `workflow_dispatch` (defaults to `dry_run: true`) | `production` env approval, `main`-only guard, non-cancelling concurrency, post-deploy smoke checks |
| [`.github/workflows/deploy-backend.yml`](../.github/workflows/deploy-backend.yml) | Re-runs backend checks, triggers Render Deploy Hook, polls Atlas health gate | Manual `workflow_dispatch` (`dry_run: true`, `confirm_production: false` defaults) | `production` env approval, `main`-only guard, non-cancelling concurrency, health gate |

---

## 2. One-Time GitHub Setup (Secrets & Environments)

### A. Create GitHub Environments
In GitHub → **Settings → Environments**:

1. Create **`preview`** (no reviewer required; restrict to branches if desired).
2. Create **`production`**:
   - Enable **Required reviewers** and add yourself (ensures every production deployment waits for explicit manual approval).
   - Under **Deployment branches and tags**, select **Selected branches and tags** → add **`main`** only.

### B. Add GitHub Secrets (Never commit values to Git)

Add these under **Settings → Environments → `production` (and `preview` for Vercel)** or **Repository Secrets**:

| Secret Name | Where to Find It |
|---|---|
| `VERCEL_TOKEN` | Vercel → **Account Settings → Tokens** → Create token (scoped to your team/project). |
| `VERCEL_ORG_ID` | Vercel → Team/Account Settings (or `.vercel/project.json` after local `vercel link`). |
| `VERCEL_PROJECT_ID` | Vercel → Project **`bimba-2-0`** → **Settings → General → Project ID**. |
| `RENDER_DEPLOY_HOOK_URL` | Render → **`Bimba AI backend`** → **Settings → Deploy Hook** (treat as a secret!). |

*(Do **not** modify any existing Vercel or Render runtime environment variables like `MONGODB_URL`, `JWT_SECRET_KEY`, `VITE_API_URL`, or AI keys.)*

---

## 3. Safe Verification Before Cutover (Zero Production Impact)

1. **Test Frontend Deploy workflow (dry run):**
   - GitHub → **Actions → Deploy Frontend (Vercel) → Run workflow**
   - `target_environment`: `preview`, `dry_run`: `true`.
   - Confirm all pre-deploy checks pass and no deploy occurs.
2. **Test Frontend Preview deploy (real preview, zero production impact):**
   - Run with `target_environment`: `preview`, `dry_run`: `false` (after adding Vercel secrets).
   - Verify the returned preview URL loads `/`, `/login`, `/placement`, and `/admin`.
3. **Test Backend Deploy workflow (dry run):**
   - GitHub → **Actions → Deploy Backend (Render) → Run workflow**
   - `dry_run`: `true`, `confirm_production`: `false`.
   - Confirm all `48` backend tests pass and the live `/api/v1/health` reports `healthy` + `atlas` connected.

---

## 4. Avoiding Duplicate Deployments (Cutover Checklist)

Only **after** Section 3 succeeds:

1. **Render:** Go to **`Bimba AI backend` → Settings → Build & Deploy → Auto-Deploy** and change from `On Commit` to **`Off`**.
   - From that point forward, Render deploys happen **only** via the CI-gated **`Deploy Backend (Render)`** workflow (or explicit Manual Deploy in Render).
2. **Vercel:** Go to **`bimba-2-0` → Settings → Git → Ignored Build Step** (or disable Git Production auto-deploy) so pushes to `main` do not trigger a second un-gated production build alongside GitHub Actions.
   - Keep the existing Vercel project, domain (`https://bimba-2-0.vercel.app`), and environment variables completely intact.
3. **Branch Protection on `main`:**
   - GitHub → **Settings → Branches → Add branch protection rule** for `main`:
     - Require a pull request before merging.
     - Require status checks to pass: **`Build & Verify Frontend`** and **`Syntax & Tests (FastAPI / Python 3.11)`**.

---

## 5. Rollback Procedures

### A. Frontend Rollback (Vercel — ~15 seconds)
1. Open Vercel → **`bimba-2-0` → Deployments**.
2. Locate the last known-good **`Production`** deployment marked **`● Ready`**.
3. Click **`…` → Promote to Production** (or **Instant Rollback**).
4. Verify:
   ```bash
   curl -I https://bimba-2-0.vercel.app/
   curl -I https://bimba-2-0.vercel.app/login
   curl -I https://bimba-2-0.vercel.app/placement
   curl -I https://bimba-2-0.vercel.app/admin
   ```

### B. Backend Rollback (Render — ~1–2 minutes)
1. Open Render → **`Bimba AI backend` → Deploys** (or Events).
2. Find the last known-good **`Live`** deployment (e.g., `d0c3007` or newer verified commit).
3. Click **`Rollback`** on that deployment.
4. Verify:
   ```bash
   curl https://bimba-ai-backend.onrender.com/api/v1/health
   curl https://bimba-ai-backend.onrender.com/api/platform/status
   ```
   Confirm `"status": "healthy"`, `"database": "connected"`, and `"database_source": "atlas"`.

### C. Source-Level Rollback (Permanent)
1. Revert the offending commit on a fix branch (`git revert <bad-sha>`).
2. Open a PR to `main`, wait for **Frontend CI** + **Backend CI** to pass, merge, and trigger the approved deploy workflow.

---

## 6. Post-Phase 2 Security Verification Checklist (After Merging Phase 2)
- `https://bimba-ai-backend.onrender.com/docs` and `/redoc` return **`404`**.
- `https://bimba-2-0.vercel.app/login` hides the testing credentials box.
- Response headers on `https://bimba-2-0.vercel.app/` include `Strict-Transport-Security`, `X-Frame-Options: DENY`, and `Content-Security-Policy`.
