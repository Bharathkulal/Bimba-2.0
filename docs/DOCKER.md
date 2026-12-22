# Bimba AI 2.0 — Docker Guide

This setup runs the **production-mode** React/Vite frontend (via Nginx) and FastAPI backend (Python `3.11.9`, matching Render) connected to your existing **MongoDB Atlas** database.

No secrets are baked into either Docker image.

## Prerequisites

- **Docker Desktop** (with WSL 2 backend on Windows) running locally.
- Valid `backend/.env` file containing your MongoDB Atlas, JWT, AI, and Cloudinary variables (never commit this file). See `backend/.env.example`.

## Architecture

- `frontend` (`http://127.0.0.1:3000` → container port `80`)
  - Multi-stage build (`node:22-alpine` → `nginx:1.27-alpine`).
  - Serves compiled SPA assets with security headers and immutable `/assets/*` caching.
  - Reverse-proxies `/api/*` → `http://backend:8000/api/*` over the internal `bimba-network` bridge.
  - Test credentials UI is stripped at build time (`VITE_ENABLE_TEST_CREDENTIALS=false`).
- `backend` (`http://127.0.0.1:8000` → container port `8000`)
  - Multi-stage build (`python:3.11.9-slim`), runs as non-root `appuser` (`uid 10001`).
  - Reads secrets at runtime via `env_file: ./backend/.env`.
  - Runs in production defaults (`ENVIRONMENT=production`, `DEBUG=False`, `ENABLE_TEST_ACCOUNTS=False`).
  - Connects directly to MongoDB Atlas (`MONGODB_FALLBACK_URL=""`).
  - Disables `/docs`, `/redoc`, and `/openapi.json` in production.

## Common Commands

### Build images
```bash
docker compose build
```

Build individually:
```bash
docker build -t bimba-ai-backend:local ./backend
docker build -t bimba-ai-frontend:local .
```

### Start the stack
```bash
docker compose up -d
```

Build and start together:
```bash
docker compose up --build -d
```

### Check status & health
```bash
docker compose ps
docker compose logs -f
docker compose logs -f backend
docker compose logs -f frontend
```

### Verify endpoints
```bash
# 1. Frontend availability (expects HTTP 200)
curl -I http://127.0.0.1:3000/
curl -I http://127.0.0.1:3000/login
curl -I http://127.0.0.1:3000/placement
curl -I http://127.0.0.1:3000/admin

# 2. Direct backend health & MongoDB Atlas connectivity
curl http://127.0.0.1:8000/api/v1/health

# 3. Frontend-to-backend reverse proxy check (same-origin)
curl http://127.0.0.1:3000/api/v1/health
curl http://127.0.0.1:3000/api/platform/status

# 4. Verify API docs are disabled in production (expects HTTP 404)
curl -I http://127.0.0.1:8000/docs
curl -I http://127.0.0.1:8000/redoc
```

### Stop & clean up
```bash
# Stop containers (preserves named volume)
docker compose down

# Stop containers and remove local build images (does NOT touch MongoDB Atlas)
docker compose down --rmi local
```

## Security Notes

- Both `.dockerignore` and `backend/.dockerignore` block `.env*` files from entering Docker build contexts.
- Ports are bound to `127.0.0.1` only (`3000` and `8000`) to avoid exposing local containers on your LAN.
- Containers run with `no-new-privileges:true` and capped JSON logs (`10m` x `3`).
- `backend/generated_docs` uses a named Docker volume (`bimba_generated_docs`) so exports persist across restarts without modifying host files.
- To test with local dev settings (e.g., `/docs` enabled), run with `ENVIRONMENT=development DEBUG=True docker compose up -d` — never leave dev mode enabled in production.
