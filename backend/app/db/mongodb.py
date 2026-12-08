"""
app/db/mongodb.py
-----------------
MongoDB connection using Motor (async driver) with TLS CA support (`certifi`)
and automatic local MongoDB fallback if Atlas is paused or IP-restricted.
"""
import logging
import certifi
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from app.core.config import settings

logger = logging.getLogger(__name__)

# ── Module-level client & db (set during lifespan startup) ──
_client: AsyncIOMotorClient | None = None
_db: AsyncIOMotorDatabase | None = None
_active_source: str = "disconnected"


async def _try_connect(uri: str, label: str) -> AsyncIOMotorClient:
    kwargs = {
        "maxPoolSize": 10,
        "minPoolSize": 1,
        "serverSelectionTimeoutMS": 4500,
        "connectTimeoutMS": 6000,
        "socketTimeoutMS": 10000,
    }
    if uri.startswith("mongodb+srv://") or "tls=true" in uri.lower() or "ssl=true" in uri.lower():
        kwargs["tlsCAFile"] = certifi.where()

    client = AsyncIOMotorClient(uri, **kwargs)
    await client.admin.command("ping")
    return client


async def connect_to_mongo() -> None:
    """
    Called once during FastAPI startup.
    Tries primary `settings.MONGODB_URL` (Atlas) first; if unreachable (e.g. paused cluster
    or IP whitelist restriction), seamlessly falls back to local MongoDB if running.
    """
    global _client, _db, _active_source

    logger.info("🔌 Connecting to primary MongoDB...")
    try:
        _client = await _try_connect(settings.MONGODB_URL, "Primary MongoDB")
        _db = _client[settings.DATABASE_NAME]
        _active_source = "atlas" if "mongodb+srv://" in settings.MONGODB_URL else "primary"
        logger.info("✅ Connected to primary MongoDB — database: '%s'", settings.DATABASE_NAME)
        return
    except Exception as primary_exc:
        logger.warning("⚠️ Primary MongoDB connection failed: %s", primary_exc)

        fallback_uri = (getattr(settings, "MONGODB_FALLBACK_URL", "") or "").strip()
        if fallback_uri and fallback_uri != settings.MONGODB_URL:
            try:
                _client = await _try_connect(fallback_uri, "Local MongoDB Fallback")
                _db = _client[settings.DATABASE_NAME]
                _active_source = "local_fallback"
                logger.info(
                    "✅ Connected to local MongoDB fallback (%s) — database: '%s'",
                    fallback_uri,
                    settings.DATABASE_NAME,
                )
                return
            except Exception as fb_exc:
                logger.error("❌ Local MongoDB fallback also failed: %s", fb_exc)

        _client = None
        _db = None
        _active_source = "disconnected"
        raise RuntimeError(f"Cannot connect to MongoDB: {primary_exc}") from primary_exc


async def close_mongo_connection() -> None:
    """Closes the Motor client and releases all pooled connections."""
    global _client, _db, _active_source
    if _client:
        _client.close()
        _client = None
        _db = None
        _active_source = "disconnected"
        logger.info("🔒 MongoDB connection closed.")


def get_database() -> AsyncIOMotorDatabase:
    """FastAPI dependency — returns the shared database instance."""
    if _db is None:
        raise RuntimeError(
            "Database not initialised. Ensure MongoDB is running and Atlas cluster/IP access is active."
        )
    return _db
