"""
backend/app/main.py
-------------------
Main FastAPI application entrypoint for BIMBA AI 2.0.
Handles lifespan events (connecting to MongoDB and creating database indexes),
enables CORS middleware for frontend communication, and mounts API v1 routes.
"""
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import FastAPI, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.core.observability import (
    configure_structured_logging,
    metrics_collector,
    sanitize_request_id,
)
from app.db import mongodb as mongodb_module
from app.db.mongodb import connect_to_mongo, close_mongo_connection, ensure_connected, get_database
from app.db.indexes import create_indexes
from app.api.v1.router import api_router
from app.api.v1.endpoints.admin import router as admin_router
from app.api.v1.endpoints.admin_intelligence import router as admin_intelligence_router
from app.api.v1.endpoints.admin_management import router as admin_management_router
from app.api.v1.endpoints.admin_devops import router as admin_devops_router
from app.api.v1.endpoints.admin_system import router as admin_system_router, public_router as platform_public_router
from app.services.devops_logger import (
    reset_current_request_id,
    schedule_devops_log,
    set_current_request_id,
)
from app.api.v1.endpoints.auth import (
    ensure_test_placement_officer_account,
    ensure_test_user_account,
    get_current_admin,
)
from app.services.ai_service import ai_gateway
from app.api.v1.endpoints.applications import router as applications_router
from app.api.v1.endpoints.placement import router as placement_router
from app.api.v1.endpoints.placement_analytics import router as placement_analytics_router
from app.api.v1.endpoints.placement_announcements import officer_router as placement_announcements_officer_router
from app.api.v1.endpoints.placement_announcements import student_router as student_announcements_router
from app.api.v1.endpoints.placement_drives import router as placement_drives_router
from app.api.v1.endpoints.placement_interviews import router as placement_interviews_router
from app.api.v1.endpoints import placement_settings as placement_settings_ep

# Configure structured JSON logging in production (human-readable in local dev)
configure_structured_logging(
    level_name=settings.LOG_LEVEL,
    use_json=settings.is_production,
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan manager.
    Runs on startup to initialize database connection and create indexes.
    Runs on shutdown to safely release connection pool.
    """
    async def _persist_ai_event(event: dict) -> None:
        if mongodb_module._db is not None:
            await mongodb_module._db.ai_request_logs.insert_one(dict(event))

    ai_gateway.set_event_sink(_persist_ai_event)

    logger.info("🚀 Starting BIMBA AI Backend...")
    try:
        await connect_to_mongo()
        if mongodb_module._db is not None:
            await create_indexes(mongodb_module._db)
            if settings.test_accounts_enabled:
                await ensure_test_user_account(mongodb_module._db)
                await ensure_test_placement_officer_account(mongodb_module._db)
            else:
                logger.info(
                    "Test account auto-seeding disabled (ENVIRONMENT=%s, ENABLE_TEST_ACCOUNTS=%s).",
                    settings.ENVIRONMENT,
                    settings.ENABLE_TEST_ACCOUNTS,
                )
    except Exception as exc:
        logger.error("⚠️ Startup database connection warning: %s", exc)
        logger.warning("Backend started with database offline. Please verify MONGODB_URL in backend/.env.")

    yield

    logger.info("🛑 Shutting down BIMBA AI Backend...")
    await close_mongo_connection()


_enable_docs = settings.api_docs_enabled
app = FastAPI(
    title="BIMBA AI API",
    description="AI-Powered Career Architecture, Resume Engineering & Placement Automation Platform API",
    version="2.0.0",
    docs_url="/docs" if _enable_docs else None,
    redoc_url="/redoc" if _enable_docs else None,
    openapi_url="/openapi.json" if _enable_docs else None,
    lifespan=lifespan,
)

# ── CORS Middleware Configuration ──
# Allows requests from Vite development servers and production domains
_default_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://bimba-2-0.vercel.app",
]
origins = list(dict.fromkeys([
    o.strip().rstrip("/")
    for o in (_default_origins + list(settings.CORS_ORIGINS))
    if o and o.strip()
]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_and_timing_middleware(request: Request, call_next):
    """Attach security headers, correlation X-Request-ID, latency tracking, and structured access logs."""
    request_id = sanitize_request_id(request.headers.get("X-Request-ID"))
    request.state.request_id = request_id
    ctx_token = set_current_request_id(request_id)
    start = time.perf_counter()
    try:
        response = await call_next(request)
    finally:
        reset_current_request_id(ctx_token)
    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)

    response.headers["X-Request-ID"] = request_id
    response.headers["X-Process-Time-Ms"] = str(elapsed_ms)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"

    path = request.url.path
    status_code = response.status_code
    metrics_collector.record_request(request.method, path, status_code, elapsed_ms, request_id)

    # Persist meaningful events to devops_logs without high-frequency noise or self-logging loops
    _skip_devops_path = (
        request.method == "OPTIONS"
        or path == "/favicon.ico"
        or path.startswith("/api/admin/devops/logs")
        or (
            status_code < 500
            and path in ("/health", "/api/v1/health", "/health/live", "/api/v1/health/live", "/health/ready", "/api/v1/health/ready")
        )
    )
    if not _skip_devops_path and mongodb_module._db is not None:
        if status_code >= 500:
            schedule_devops_log(
                mongodb_module._db,
                severity="ERROR",
                module="api",
                event_code="HTTP_SERVER_ERROR",
                message=f"Server error {status_code} on {request.method} {path}",
                request_id=request_id,
                http_method=request.method,
                route=path,
                status_code=status_code,
                duration_ms=elapsed_ms,
            )
        elif elapsed_ms >= metrics_collector.SLOW_REQUEST_THRESHOLD_MS:
            schedule_devops_log(
                mongodb_module._db,
                severity="WARNING",
                module="api",
                event_code="HTTP_SLOW_REQUEST",
                message=f"Slow request ({elapsed_ms}ms) on {request.method} {path}",
                request_id=request_id,
                http_method=request.method,
                route=path,
                status_code=status_code,
                duration_ms=elapsed_ms,
            )
        elif status_code in (401, 403, 429):
            schedule_devops_log(
                mongodb_module._db,
                severity="WARNING",
                module="api",
                event_code=f"HTTP_{status_code}",
                message=f"Request returned HTTP {status_code} on {request.method} {path}",
                request_id=request_id,
                http_method=request.method,
                route=path,
                status_code=status_code,
                duration_ms=elapsed_ms,
            )

    if path not in ("/health/live", "/api/v1/health/live"):
        log_fn = (
            logger.error
            if status_code >= 500
            else logger.warning
            if elapsed_ms >= metrics_collector.SLOW_REQUEST_THRESHOLD_MS
            else logger.info
        )
        log_fn(
            "%s %s -> %s (%.2fms)",
            request.method,
            path,
            status_code,
            elapsed_ms,
            extra={
                "event": "http_request",
                "request_id": request_id,
                "method": request.method,
                "path": path,
                "status_code": status_code,
                "duration_ms": elapsed_ms,
            },
        )
    return response


@app.exception_handler(Exception)
async def global_unhandled_exception_handler(request: Request, exc: Exception):
    """Prevent accidental stack trace or secret leakage on unexpected server errors."""
    request_id = getattr(request.state, "request_id", sanitize_request_id(None))
    metrics_collector.record_exception(request.method, request.url.path, exc, request_id)
    schedule_devops_log(
        mongodb_module._db,
        severity="CRITICAL",
        module="api",
        event_code="UNHANDLED_EXCEPTION",
        message=f"Unhandled {type(exc).__name__} on {request.method} {request.url.path}",
        request_id=request_id,
        http_method=request.method,
        route=request.url.path,
        status_code=500,
        error_details={"error_type": type(exc).__name__},
    )
    logger.exception(
        "Unhandled error on %s %s",
        request.method,
        request.url.path,
        extra={
            "event": "unhandled_exception",
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": 500,
            "error_type": type(exc).__name__,
        },
    )
    return JSONResponse(
        status_code=500,
        headers={"X-Request-ID": request_id},
        content={
            "detail": "An internal server error occurred. Please retry.",
            "request_id": request_id,
        },
    )


# ── Health Check & Monitoring Endpoints ──
@app.get("/", tags=["System"])
async def root():
    return {
        "app": settings.APP_NAME,
        "version": "2.0.0",
        "status": "online",
        "documentation": "/docs" if settings.api_docs_enabled else None,
    }


@app.get("/health/live", tags=["System"])
@app.get("/api/v1/health/live", tags=["System"])
async def liveness_probe():
    """Fast zero-DB liveness probe for uptime monitors and orchestrators."""
    return {
        "status": "alive",
        "uptime_seconds": metrics_collector.uptime_seconds,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/health/ready", tags=["System"])
@app.get("/api/v1/health/ready", tags=["System"])
async def readiness_probe(request: Request):
    """Strict readiness probe returning HTTP 503 when MongoDB is unreachable."""
    override = request.app.dependency_overrides.get(get_database)
    db = override() if override is not None else mongodb_module._db
    if db is None and override is None:
        await ensure_connected()
        db = mongodb_module._db

    if db is not None:
        try:
            await db.command("ping")
            return {
                "status": "ready",
                "database": "connected",
                "uptime_seconds": metrics_collector.uptime_seconds,
            }
        except Exception as exc:
            err_code = mongodb_module._classify_mongo_error(exc)
            return JSONResponse(
                status_code=503,
                content={
                    "status": "not_ready",
                    "database": "unreachable",
                    "database_error": err_code,
                },
            )
    return JSONResponse(
        status_code=503,
        content={
            "status": "not_ready",
            "database": "unreachable",
            "database_error": mongodb_module._last_error_code or "disconnected",
        },
    )


@app.get("/api/admin/monitoring/metrics", tags=["Admin Monitoring"])
async def admin_monitoring_metrics(_admin: dict = Depends(get_current_admin)):
    """Authorized admin endpoint exposing live latency, error rate, and sanitized error events."""
    return metrics_collector.snapshot()


def _has_real_key(val: str) -> bool:
    cleaned = (val or "").strip().lower()
    return bool(cleaned) and not cleaned.startswith("your-") and cleaned not in {"changeme", "none", "null"}


@app.get("/health", tags=["System"])
@app.get("/api/v1/health", tags=["System"])
async def health_check(request: Request):
    """Health check endpoint verifying database ping connectivity and service readiness (booleans only)."""
    override = request.app.dependency_overrides.get(get_database)
    db = override() if override is not None else mongodb_module._db

    if db is None and override is None:
        await ensure_connected()
        db = mongodb_module._db

    db_status = "unreachable"
    db_error = mongodb_module._last_error_code or ""
    if db is not None:
        try:
            await db.command("ping")
            db_status = "connected"
            db_error = ""
        except Exception as exc:
            db_status = "unreachable"
            db_error = mongodb_module._classify_mongo_error(exc)

    payload = {
        "status": "healthy" if db_status == "connected" else "degraded",
        "database": db_status,
        "database_name": settings.DATABASE_NAME,
        "database_source": mongodb_module._active_source if override is None else "override",
        "uptime_seconds": metrics_collector.uptime_seconds,
        "error_summary": metrics_collector.error_summary(),
        "services": {
            "ai_gemini": _has_real_key(settings.GEMINI_API_KEY),
            "ai_groq": _has_real_key(settings.GROQ_API_KEY),
            "ai_openrouter": _has_real_key(settings.OPENROUTER_API_KEY),
            "cloudinary": _has_real_key(settings.CLOUDINARY_CLOUD_NAME) and _has_real_key(settings.CLOUDINARY_API_KEY),
            "jobs_jsearch": _has_real_key(settings.RAPIDAPI_KEY),
            "jobs_adzuna": _has_real_key(settings.ADZUNA_APP_ID) and _has_real_key(settings.ADZUNA_APP_KEY),
        },
    }
    if db_error:
        payload["database_error"] = db_error
    return payload


# ── Mount API v1 Routers & Direct Placement / Applications Routers ──
app.include_router(api_router)
app.include_router(admin_router, prefix="/api")
app.include_router(admin_management_router, prefix="/api")
app.include_router(admin_intelligence_router, prefix="/api")
app.include_router(admin_system_router, prefix="/api")
app.include_router(admin_devops_router, prefix="/api")
app.include_router(platform_public_router, prefix="/api")
app.include_router(applications_router, prefix="/api")
app.include_router(placement_settings_ep.users_router, prefix="/api")
app.include_router(placement_settings_ep.roles_router, prefix="/api")
app.include_router(placement_settings_ep.permissions_router, prefix="/api")
app.include_router(placement_settings_ep.departments_router, prefix="/api")
app.include_router(placement_settings_ep.academic_years_router, prefix="/api")
app.include_router(placement_settings_ep.audit_logs_router, prefix="/api")
app.include_router(placement_settings_ep.settings_router, prefix="/api")
app.include_router(placement_announcements_officer_router, prefix="/api")
app.include_router(student_announcements_router, prefix="/api")
app.include_router(placement_analytics_router, prefix="/api")
app.include_router(placement_interviews_router, prefix="/api")
app.include_router(placement_drives_router, prefix="/api")
app.include_router(placement_router, prefix="/api")
