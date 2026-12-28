"""
backend/scripts/create_admin.py
-------------------------------
Safely create a Platform Admin account in MongoDB using bcrypt password hashing
and hidden terminal input (`getpass`) so passwords never appear in logs or history.

Usage (from D:\\Bimba 2.0\\backend):
    py scripts/create_admin.py
"""
import asyncio
import getpass
import sys
from datetime import datetime, timezone
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import hash_password  # noqa: E402
from app.db import mongodb as mongodb_module  # noqa: E402
from app.db.mongodb import close_mongo_connection, connect_to_mongo  # noqa: E402


async def create_admin() -> None:
    print("\n=== BIMBA AI — Create Platform Admin Account ===\n")

    full_name = input("Full name [Platform Admin]: ").strip() or "Platform Admin"
    username = input("Admin username (lowercase, no spaces): ").strip().lower()
    email = input("Admin email: ").strip().lower()
    password = getpass.getpass("Admin password (min 8 chars, hidden): ")
    confirm = getpass.getpass("Confirm password (hidden): ")

    if not username or " " in username:
        print("\nERROR: Username is required and cannot contain spaces.")
        return
    if "@" not in email or "." not in email.split("@")[-1]:
        print("\nERROR: Please enter a valid email address.")
        return
    if len(password) < 8:
        print("\nERROR: Password must be at least 8 characters long.")
        return
    if password != confirm:
        print("\nERROR: Passwords do not match.")
        return

    await connect_to_mongo()
    try:
        db = mongodb_module._db
        if db is None:
            print("\nERROR: Could not connect to MongoDB.")
            return

        existing = await db.users.find_one(
            {"$or": [{"email": email}, {"username": username}]}
        )
        if existing:
            print(
                f"\nERROR: An account already exists with email='{existing.get('email')}' "
                f"or username='{existing.get('username')}' (role='{existing.get('role')}')."
            )
            print("No changes were made.")
            return

        now = datetime.now(timezone.utc)
        result = await db.users.insert_one(
            {
                "full_name": full_name,
                "username": username,
                "email": email,
                "hashed_password": hash_password(password),
                "role": "admin",
                "is_platform_admin": True,
                "is_active": True,
                "created_at": now,
                "updated_at": now,
            }
        )
        user_id = str(result.inserted_id)

        if not await db.user_profiles.find_one({"user_id": user_id}):
            await db.user_profiles.insert_one(
                {
                    "user_id": user_id,
                    "bio": "",
                    "skills": [],
                    "experience_years": 0,
                    "education": [],
                    "avatar_url": "",
                    "created_at": now,
                    "updated_at": now,
                }
            )

        print("\nSUCCESS: Admin account created in MongoDB.")
        print(f"  Database : {db.name}")
        print(f"  Username : {username}")
        print(f"  Email    : {email}")
        print(f"  Role     : admin (is_platform_admin=True)")
        print("\nSign in at http://localhost:3000/admin (or your live /admin URL).\n")
    finally:
        await close_mongo_connection()


if __name__ == "__main__":
    asyncio.run(create_admin())
