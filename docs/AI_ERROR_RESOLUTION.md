# Bimba AI 2.0 — AI-Assisted DevOps Error Resolution

A **controlled, human-in-the-loop** triage and repair workflow reusing the existing approved AI Gateway (**Gemini → Groq → OpenRouter**).

> **Zero Blind Auto-Fixing:** This workflow **never** modifies `main`, **never** auto-applies patches to source code, **never** executes commands from AI output, **never** touches MongoDB Atlas, and **never** merges unreviewed changes.

---

## Controlled 8-Step Repair Workflow

1. **Detect Failure:** Triggers on failed `Frontend CI` or `Backend CI` runs (`.github/workflows/ai-error-resolution.yml`) or manual run inspection (`workflow_dispatch` with `run_id`).
2. **Collect Logs:** Downloads only the failed job logs (bounded tail) and optional JUnit XML test report.
3. **Redact Secrets:** Applies [`redact_for_ai()`](../backend/scripts/ai_devops_analyzer.py) (MongoDB URIs, Bearer JWTs, passwords, API keys, GitHub tokens, AWS keys, Render deploy hooks) **before** any log leaves the runner or hits AI.
4. **Analyze Root Cause:** Classifies deterministic error categories (`failing_pytest`, `failing_vitest`, `frontend_build_error`, `backend_exception`, `api_failure`, `dependency_conflict`) and sends only the redacted excerpt to the approved `ai_gateway`.
   - When no AI provider key is configured (or `--no-ai` is used), reports `ai_status: "skipped"` honestly with deterministic findings — never fabricates analysis.
5. **Publish Advisory Fix Report:** Outputs summary, probable root cause, affected files, **proposed unified diff (text only)**, side effects, and verification checklist to `$GITHUB_STEP_SUMMARY`, downloadable artifacts (`14` days), and an advisory GitHub Issue for human review.
6. **Separate Fix Branch (Human):** Developer creates a dedicated `fix/<issue>` branch and applies only vetted changes.
7. **Re-run Automated Tests:** Opening a PR runs **Frontend CI** (`npm test` + `npm run build`) and **Backend CI** (`compileall` + `pytest`).
8. **Human Review & Merge:** Merge to `main` only after human approval and all required checks pass; deploy using Phase 5 controlled workflows.

---

## Local CLI Usage

```bash
# Deterministic offline triage (zero AI calls)
python backend/scripts/ai_devops_analyzer.py \
  --log-file build.log \
  --junit-xml backend/pytest-report.xml \
  --no-ai \
  --output-md triage.md

# With existing approved AI gateway keys loaded from backend/.env
python backend/scripts/ai_devops_analyzer.py \
  --log-file ci_failure.log \
  --workflow-name "Backend CI" \
  --branch "ci/phase3-validation" \
  --output-md triage.md \
  --output-json triage.json
```

---

## Optional GitHub Secrets for AI Analysis
Add any (or all) of these in **GitHub → Settings → Secrets and variables → Actions** (the workflow falls back gracefully if omitted):
- `GEMINI_API_KEY` *(primary)*
- `GROQ_API_KEY` *(fallback 1)*
- `OPENROUTER_API_KEY` *(fallback 2)*

*(Never pass `MONGODB_URL`, `JWT_SECRET_KEY`, `CLOUDINARY_API_SECRET`, or `RENDER_DEPLOY_HOOK_URL` to this workflow.)*
