"""
app/core/config.py
------------------
Centralised settings loaded from the .env file.
Pydantic BaseSettings automatically reads environment variables.
"""
from pathlib import Path
from pydantic_settings import BaseSettings
from pydantic import field_validator
from typing import List
import json

_BACKEND_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    # ── App & Environment ────────────────────────────────
    APP_NAME: str = "BIMBA AI"
    ENVIRONMENT: str = "production"  # development | staging | production | test
    DEBUG: bool = False
    ENABLE_TEST_ACCOUNTS: bool = False
    PORT: int = 8000

    # ── Optional Observability ───────────────────────────
    LOG_LEVEL: str = "INFO"
    SENTRY_DSN: str = ""  # Optional free-tier Sentry DSN; inert when empty
    DEVOPS_LOG_RETENTION_DAYS: int = 30
    DEVOPS_INCIDENT_RETENTION_DAYS: int = 90

    # ── Optional SMTP Email Notifications ────────────────
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASS: str = ""

    @field_validator("ENVIRONMENT", mode="before")
    @classmethod
    def normalize_environment(cls, v):
        cleaned = str(v or "production").strip().lower()
        return cleaned if cleaned else "production"

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT in {"production", "prod"}

    @property
    def api_docs_enabled(self) -> bool:
        return (not self.is_production) and bool(self.DEBUG)

    @property
    def test_accounts_enabled(self) -> bool:
        return (not self.is_production) and bool(self.ENABLE_TEST_ACCOUNTS)

    # ── MongoDB ──────────────────────────────────────────
    MONGODB_URL: str
    MONGODB_FALLBACK_URL: str = "mongodb://127.0.0.1:27017"
    DATABASE_NAME: str = "bimba_ai"

    # ── JWT ──────────────────────────────────────────────
    JWT_SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours

    # ── AI Providers ─────────────────────────────────────
    GEMINI_API_KEY: str = ""
    GROQ_API_KEY: str = ""
    OPENROUTER_API_KEY: str = ""

    # ── Cloudinary Storage ───────────────────────────────
    CLOUDINARY_CLOUD_NAME: str = ""
    CLOUDINARY_API_KEY: str = ""
    CLOUDINARY_API_SECRET: str = ""

    # ── Job & Internship Data Providers (Optional Live APIs) ──
    RAPIDAPI_KEY: str = ""
    JSEARCH_RAPIDAPI_HOST: str = "jsearch.p.rapidapi.com"
    ADZUNA_APP_ID: str = ""
    ADZUNA_APP_KEY: str = ""

    # ── Security / Rate Limiting ─────────────────────────
    AUTH_RATE_LIMIT_PER_MIN: int = 60

    # ── CORS ─────────────────────────────────────────────
    CORS_ORIGINS: List[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors(cls, v):
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return []
            if raw.startswith("["):
                parsed = json.loads(raw)
            else:
                parsed = [item.strip() for item in raw.split(",") if item.strip()]
            return [str(item).strip().rstrip("/") for item in parsed if str(item).strip()]
        if isinstance(v, list):
            return [str(item).strip().rstrip("/") for item in v if str(item).strip()]
        return v

    model_config = {
        "env_file": str(_BACKEND_ENV),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


# Single shared instance — import this everywhere
settings = Settings()
