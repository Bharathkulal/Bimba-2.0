# Bimba AI 2.0 — Database Backup, Recovery & Environment Separation

## 1. Staging vs Production Separation

| Layer | Production (Live) | Local / Test / CI | Recommended Future Staging |
|---|---|---|---|
| **Frontend** | Vercel `main` (`https://bimba-2-0.vercel.app`) | `npm run dev` / Docker `127.0.0.1:3000` | Vercel Preview (`develop` / PR branches) |
| **Backend** | Render `Bimba AI backend` (`ENVIRONMENT=production`) | FastAPI local / Docker `127.0.0.1:8000` | Separate Render service (`ENVIRONMENT=staging`) |
| **Database** | MongoDB Atlas `bimba_ai` | In-memory mock DBs (CI & tests — **zero Atlas access**) | Separate Atlas database (`bimba_ai_staging`) or cluster |
| **Secrets** | Render & Vercel dashboards + GitHub `production` env | Local gitignored `backend/.env` | Separate staging secrets (never share prod JWT secret) |

> **Important:** Right now, Vercel Preview deployments share the project's `VITE_API_URL` unless overridden for the **Preview** scope. Always override `VITE_API_URL` to a staging backend before letting Preview deployments perform write operations against live data.

---

## 2. MongoDB Atlas Backup Strategy

### Current Tier Awareness
- **Atlas M0 (Free tier):** Does **not** include continuous cloud backup snapshots. Rely on scheduled logical backups (`mongodump`) stored securely offline/encrypted until upgrading to M10+.
- **Atlas M10+ (Recommended for institutional launch):** Enable **Automated Cloud Backups** (daily snapshots, 7-day+ retention, point-in-time recovery optional).

### Safe On-Demand Logical Backup (`mongodump`)
Run **only** on a trusted machine using an environment variable — never paste the URI directly into shared commands or commit backup archives to Git:

```bash
# Requires MongoDB Database Tools (`mongodump` / `mongorestore`)
# Set MONGODB_BACKUP_URI in your local shell session first (never log or commit it)
mongodump --uri="$MONGODB_BACKUP_URI" --db=bimba_ai --gzip --archive="bimba_ai_$(date +%Y%m%d).archive.gz"
```

Verify the backup archive is non-empty and store it in encrypted storage (e.g., encrypted cloud drive outside GitHub).

### Safe Restore Drill (Always Test on a Separate DB First!)
Never restore directly over live `bimba_ai` without first verifying the archive into a temporary database name:

```bash
# 1. Restore into a separate test database (zero production impact)
mongorestore --uri="$MONGODB_RESTORE_URI" \
  --nsFrom="bimba_ai.*" \
  --nsTo="bimba_ai_restore_check.*" \
  --gzip --archive="bimba_ai_YYYYMMDD.archive.gz"

# 2. Verify collection counts (users, resumes, applications, placement_drives, etc.)
# 3. Only after verification and explicit approval, plan a production restore window.
```

---

## 3. Recovery Objectives & Incident Response

- **Target RPO (Recovery Point Objective):** ≤ 24 hours (daily `mongodump` or Atlas snapshot).
- **Target RTO (Recovery Time Objective):**
  - Frontend bad deploy → **< 1 min** (Vercel instant rollback to previous Ready deployment).
  - Backend bad deploy → **~2 min** (Render Deploys → Rollback to previous Live deployment).
  - MongoDB Atlas connectivity incident → Check Atlas **Network Access** (`0.0.0.0/0` Active) + `MONGODB_URL` validity; Render auto-reconnects on `/api/v1/health`.
- **Full rollback steps:** See [`docs/CICD_AND_ROLLBACK.md`](./CICD_AND_ROLLBACK.md).
- **Monitoring & alert thresholds:** See [`docs/MONITORING_AND_ALERTS.md`](./MONITORING_AND_ALERTS.md).
