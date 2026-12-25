"""
app/db/mongodb.py
-----------------
MongoDB connection using Motor (async driver) with TLS CA support (`certifi`)
and automatic local MongoDB fallback if Atlas is paused or IP-restricted.
"""
import asyncio
import logging
import time
import certifi
from fastapi import HTTPException
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from app.core.config import settings

logger = logging.getLogger(__name__)

# ── Module-level client & db (set during lifespan startup) ──
_client: AsyncIOMotorClient | None = None
_db: AsyncIOMotorDatabase | None = None
_active_source: str = "disconnected"
_last_error_code: str = ""
_last_reconnect_attempt: float = 0.0
_reconnect_lock = asyncio.Lock()
_RECONNECT_COOLDOWN_SEC = 10.0


def _classify_mongo_error(exc: Exception) -> str:
    """Return a safe, non-secret error category for diagnostics."""
    msg = str(exc).lower()
    if "authentication failed" in msg or "auth failed" in msg or "bad auth" in msg:
        return "authentication_failed"
    if "tlsv1_alert_internal_error" in msg or "ssl handshake failed" in msg:
        return "ip_not_whitelisted_or_tls_error"
    if "dns" in msg or "nxdomain" in msg or "resolution" in msg or "invalid uri" in msg:
        return "invalid_uri_or_dns"
    if "timed out" in msg or "timeout" in msg:
        return "connection_timeout"
    if "connection refused" in msg:
        return "connection_refused"
    return type(exc).__name__


async def _try_connect(uri: str, label: str) -> AsyncIOMotorClient:
    kwargs = {
        "maxPoolSize": 10,
        "minPoolSize": 1,
        "serverSelectionTimeoutMS": 8000,
        "connectTimeoutMS": 8000,
        "socketTimeoutMS": 15000,
        "maxIdleTimeMS": 45000,
        "retryWrites": True,
        "retryReads": True,
    }
    if uri.startswith("mongodb+srv://") or "tls=true" in uri.lower() or "ssl=true" in uri.lower():
        kwargs["tlsCAFile"] = certifi.where()

    client = AsyncIOMotorClient(uri, **kwargs)
    try:
        await client.admin.command("ping")
        return client
    except Exception:
        client.close()
        raise


async def connect_to_mongo() -> None:
    """
    Called once during FastAPI startup.
    Tries primary `settings.MONGODB_URL` (Atlas) first; if unreachable (e.g. paused cluster
    or IP whitelist restriction), seamlessly falls back to local MongoDB if running.
    """
    global _client, _db, _active_source, _last_error_code

    logger.info("🔌 Connecting to primary MongoDB...")
    try:
        primary_uri = (settings.MONGODB_URL or "").strip()
        _client = await _try_connect(primary_uri, "Primary MongoDB")
        _db = _client[settings.DATABASE_NAME]
        _active_source = "atlas" if "mongodb+srv://" in primary_uri else "primary"
        _last_error_code = ""
        logger.info("✅ Connected to primary MongoDB — database: '%s'", settings.DATABASE_NAME)
        return
    except Exception as primary_exc:
        _last_error_code = _classify_mongo_error(primary_exc)
        logger.warning("⚠️ Primary MongoDB connection failed (%s): %s", _last_error_code, primary_exc)

        fallback_uri = (getattr(settings, "MONGODB_FALLBACK_URL", "") or "").strip()
        if fallback_uri and fallback_uri != (settings.MONGODB_URL or "").strip():
            try:
                _client = await _try_connect(fallback_uri, "Local MongoDB Fallback")
                _db = _client[settings.DATABASE_NAME]
                _active_source = "local_fallback"
                _last_error_code = ""
                logger.info(
                    "✅ Connected to local MongoDB fallback (%s) — database: '%s'",
                    fallback_uri,
                    settings.DATABASE_NAME,
                )
                try:
                    from app.services.devops_logger import schedule_devops_log

                    schedule_devops_log(
                        _db,
                        severity="ERROR",
                        module="mongodb",
                        event_code="DB_PRIMARY_CONNECT_FAILED",
                        message=f"Primary MongoDB unreachable ({_last_error_code}); fell back to local database.",
                        error_details={"error_code": _last_error_code, "active_source": "local_fallback"},
                    )
                except Exception:
                    pass
                return
            except Exception as fb_exc:
                logger.error("❌ Local MongoDB fallback also failed: %s", fb_exc)

        _client = None
        _db = None
        _active_source = "disconnected"
        raise RuntimeError(f"Cannot connect to MongoDB ({_last_error_code})") from primary_exc


async def ensure_connected(force: bool = False) -> bool:
    """Best-effort reconnect helper with cooldown so Atlas recovery works without redeploying."""
    global _last_reconnect_attempt
    if _db is not None:
        return True
    now = time.monotonic()
    if not force and (now - _last_reconnect_attempt) < _RECONNECT_COOLDOWN_SEC:
        return False
    async with _reconnect_lock:
        if _db is not None:
            return True
        now = time.monotonic()
        if not force and (now - _last_reconnect_attempt) < _RECONNECT_COOLDOWN_SEC:
            return False
        _last_reconnect_attempt = now
        try:
            await connect_to_mongo()
            return _db is not None
        except Exception:
            return False


async def close_mongo_connection() -> None:
    """Closes the Motor client and releases all pooled connections."""
    global _client, _db, _active_source, _last_error_code
    if _client:
        _client.close()
        _client = None
        _db = None
        _active_source = "disconnected"
        _last_error_code = ""
        logger.info("🔒 MongoDB connection closed.")


async def get_database() -> AsyncIOMotorDatabase:
    """FastAPI dependency — returns the shared database instance (or clean 503)."""
    if _db is None:
        await ensure_connected()
    if _db is None:
        raise HTTPException(
            status_code=503,
            detail=(
                "Database is currently unreachable "
                f"({_last_error_code or 'disconnected'}). "
                "Verify MongoDB Atlas Network Access allows 0.0.0.0/0 and MONGODB_URL is valid."
            ),
        )
    return _db
