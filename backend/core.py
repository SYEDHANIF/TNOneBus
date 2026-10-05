"""TN OneBus AI - Core: config, db, security, RBAC, audit, errors, helpers."""
import os
import uuid
import jwt
import bcrypt
import logging
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Any

from dotenv import load_dotenv
load_dotenv(Path(__file__).parent / ".env")

from fastapi import Request, HTTPException, Depends
from motor.motor_asyncio import AsyncIOMotorClient

logger = logging.getLogger("onebus")
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")

# ---------- DB ----------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

# ---------- Config ----------
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = 60 * 12

ROLES = ["passenger", "operator", "admin", "safety_officer", "support"]

# ---------- Helpers ----------
def new_id() -> str:
    return str(uuid.uuid4())

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

def now_dt() -> datetime:
    return datetime.now(timezone.utc)

def new_correlation_id() -> str:
    return "cid-" + uuid.uuid4().hex[:16]

def gen_pnr() -> str:
    return "TN" + uuid.uuid4().hex[:8].upper()

# ---------- Security ----------
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False

def create_access_token(user_id: str, email: str, roles: List[str]) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "roles": roles,
        "type": "access",
        "exp": now_dt() + timedelta(minutes=ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

def extract_token(request: Request) -> Optional[str]:
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        return auth[7:]
    return request.cookies.get("access_token")

async def get_current_user(request: Request) -> dict:
    token = extract_token(request)
    if not token:
        raise HTTPException(status_code=401, detail={"code": "NOT_AUTHENTICATED", "message": "Not authenticated"})
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail={"code": "SESSION_EXPIRED", "message": "Session expired. Please sign in again."})
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail={"code": "INVALID_TOKEN", "message": "Invalid token"})
    user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail={"code": "USER_NOT_FOUND", "message": "User not found"})
    return user

async def get_optional_user(request: Request) -> Optional[dict]:
    try:
        return await get_current_user(request)
    except HTTPException:
        return None

def require_roles(*allowed: str):
    async def _dep(user: dict = Depends(get_current_user)) -> dict:
        user_roles = set(user.get("roles", []))
        if "admin" in user_roles:
            return user
        if not user_roles.intersection(allowed):
            raise HTTPException(status_code=403, detail={"code": "FORBIDDEN", "message": "You do not have access to this resource."})
        return user
    return _dep

def get_correlation_id(request: Request) -> str:
    return request.headers.get("X-Correlation-Id") or new_correlation_id()

# ---------- Audit ----------
async def audit(action: str, *, actor_id: Optional[str] = None, actor_role: Optional[str] = None,
                correlation_id: Optional[str] = None, entity_type: Optional[str] = None,
                entity_id: Optional[str] = None, metadata: Optional[dict] = None):
    doc = {
        "id": new_id(),
        "action": action,
        "actor_id": actor_id,
        "actor_role": actor_role,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "correlation_id": correlation_id or new_correlation_id(),
        "metadata": metadata or {},
        "created_at": now_iso(),
    }
    try:
        await db.audit_events.insert_one(doc)
    except Exception as e:
        logger.warning(f"audit failed: {e}")

# ---------- Error helper ----------
class AppError(HTTPException):
    def __init__(self, code: str, message: str, status_code: int = 400, extra: Optional[dict] = None):
        detail = {"code": code, "message": message}
        if extra:
            detail.update(extra)
        super().__init__(status_code=status_code, detail=detail)

def clean(doc: Any):
    """Remove mongo _id recursively-safe for single docs/lists."""
    if isinstance(doc, list):
        return [clean(d) for d in doc]
    if isinstance(doc, dict):
        doc.pop("_id", None)
    return doc
