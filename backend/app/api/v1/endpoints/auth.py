"""
app/api/v1/endpoints/auth.py
----------------------------
Authentication endpoints:
  POST /api/v1/auth/register  — create a new user account
  POST /api/v1/auth/login     — login and receive a JWT
  GET  /api/v1/auth/me        — get the current authenticated user
"""
import logging
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.core.security import hash_password, verify_password, create_access_token, decode_access_token
from app.db.mongodb import get_database
from app.schemas.auth import RegisterRequest, LoginRequest, TokenResponse, UserResponse

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Authentication"])
bearer_scheme = HTTPBearer()

TEST_ACCOUNT_USERNAME = "bca25008"
TEST_ACCOUNT_EMAIL = "bca25008@bimba.test"
TEST_ACCOUNT_PASSWORD = "29-05-2007"
TEST_ACCOUNT_FULL_NAME = "BCA25008 Test Student"


async def ensure_test_user_account(db: AsyncIOMotorDatabase) -> None:
    """
    Idempotently ensure the configured testing login account (`bca25008`)
    exists in MongoDB without resetting or modifying existing user data.
    """
    existing = await db.users.find_one({"username": TEST_ACCOUNT_USERNAME})
    if not existing:
        existing = await db.users.find_one({"email": TEST_ACCOUNT_EMAIL})
    if existing:
        return

    now = datetime.now(timezone.utc)
    user_doc = {
        "full_name": TEST_ACCOUNT_FULL_NAME,
        "username": TEST_ACCOUNT_USERNAME,
        "email": TEST_ACCOUNT_EMAIL,
        "hashed_password": hash_password(TEST_ACCOUNT_PASSWORD),
        "role": "student",
        "is_active": True,
        "is_test_account": True,
        "created_at": now,
        "updated_at": now,
    }
    res = await db.users.insert_one(user_doc)
    user_id = str(res.inserted_id)

    if not await db.user_profiles.find_one({"user_id": user_id}):
        await db.user_profiles.insert_one({
            "user_id": user_id,
            "headline": "BCA Student",
            "college": "Dr. B. B. Hegde First Grade College, Kundapura",
            "program": "BCA",
            "bio": "",
            "skills": [],
            "education": [],
            "experience": [],
            "created_at": now,
            "updated_at": now,
        })
    logger.info("✅ Seeded testing login account: username='%s'", TEST_ACCOUNT_USERNAME)

_AUTH_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _enforce_auth_rate_limit(request: Request) -> None:
    """Sliding-window 60s rate limit per client IP on login/register to resist brute force."""
    limit = max(5, int(getattr(settings, "AUTH_RATE_LIMIT_PER_MIN", 60) or 60))
    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    bucket = _AUTH_RATE_BUCKETS[client_ip]
    while bucket and (now - bucket[0]) > 60.0:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please wait a minute and try again.",
        )
    bucket.append(now)


# ── Dependency: get current authenticated user ─────────────────────────────────

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncIOMotorDatabase = Depends(get_database),
) -> dict:
    """Validate the Bearer JWT and return the user document."""
    token = credentials.credentials
    payload = decode_access_token(token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token payload invalid.")

    try:
        oid = ObjectId(user_id)
    except (InvalidId, Exception):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token subject.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = await db.users.find_one({"_id": oid})
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found.")
    if not user.get("is_active", True):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")
    return user


# ── POST /register ─────────────────────────────────────────────────────────────

@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    request: Request,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Register a new user. Returns a JWT on success."""
    _enforce_auth_rate_limit(request)

    # Check if email already exists
    existing = await db.users.find_one({"email": payload.email.lower()})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    now = datetime.now(timezone.utc)
    user_doc = {
        "full_name": payload.full_name.strip(),
        "email": payload.email.lower(),
        "hashed_password": hash_password(payload.password),
        "role": "student",
        "is_active": True,
        "created_at": now,
        "updated_at": now,
    }
    if payload.username and payload.username.strip():
        clean_uname = payload.username.strip().lower()
        if await db.users.find_one({"username": clean_uname}):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This username is already taken.",
            )
        user_doc["username"] = clean_uname

    result = await db.users.insert_one(user_doc)
    user_id = str(result.inserted_id)

    # Also create an empty user profile document
    await db.user_profiles.insert_one({
        "user_id": user_id,
        "bio": "",
        "skills": [],
        "experience_years": 0,
        "education": [],
        "avatar_url": "",
        "created_at": now,
        "updated_at": now,
    })

    access_token = create_access_token(data={"sub": user_id})
    logger.info("✅ New user registered: %s", payload.email)

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


# ── POST /login ────────────────────────────────────────────────────────────────

@router.post("/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Login with email or username and password. Returns a JWT on success."""
    _enforce_auth_rate_limit(request)

    identifier = (payload.username or payload.email or "").strip().lower()
    if identifier in (TEST_ACCOUNT_USERNAME, TEST_ACCOUNT_EMAIL):
        await ensure_test_user_account(db)

    user = await db.users.find_one({"email": identifier})
    if not user:
        user = await db.users.find_one({"username": identifier})

    if not user or not verify_password(payload.password, user["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username/email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.get("is_active", True):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")

    user_id = str(user["_id"])
    access_token = create_access_token(data={"sub": user_id})
    logger.info("✅ User logged in: %s", identifier)

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


# ── GET /me ────────────────────────────────────────────────────────────────────

@router.get("/me", response_model=UserResponse)
async def get_me(current_user: dict = Depends(get_current_user)):
    """Return the currently authenticated user's profile."""
    created_at = current_user.get("created_at")
    return UserResponse(
        id=str(current_user["_id"]),
        full_name=current_user["full_name"],
        email=current_user["email"],
        username=current_user.get("username"),
        role=current_user.get("role", "student"),
        is_active=current_user.get("is_active", True),
        created_at=created_at.isoformat() if hasattr(created_at, "isoformat") else str(created_at or ""),
    )
