"""Auth + Users routers (/api/v1/auth, /api/v1/users)."""
from fastapi import APIRouter, Depends, Request, HTTPException
from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List

from core import (db, new_id, now_iso, hash_password, verify_password, create_access_token,
                  get_current_user, get_correlation_id, audit, AppError)

auth_router = APIRouter(prefix="/auth", tags=["auth"])
users_router = APIRouter(prefix="/users", tags=["users"])


class RegisterBody(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str
    phone: Optional[str] = None
    language: str = "en"


class LoginBody(BaseModel):
    email: EmailStr
    password: str


def _public_user(u: dict) -> dict:
    u = dict(u)
    u.pop("password_hash", None)
    u.pop("_id", None)
    return u


@auth_router.post("/register")
async def register(body: RegisterBody, request: Request):
    cid = get_correlation_id(request)
    email = body.email.lower()
    if await db.users.find_one({"email": email}):
        raise AppError("EMAIL_EXISTS", "An account with this email already exists.", 409)
    user = {
        "id": new_id(), "email": email, "password_hash": hash_password(body.password),
        "name": body.name, "phone": body.phone, "roles": ["passenger"], "language": body.language,
        "status": "active", "mfa_enabled": False, "created_at": now_iso(), "updated_at": now_iso(),
    }
    await db.users.insert_one(user)
    await audit("LOGIN", actor_id=user["id"], actor_role="passenger", correlation_id=cid,
                entity_type="user", entity_id=user["id"], metadata={"event": "register"})
    token = create_access_token(user["id"], email, user["roles"])
    return {"token": token, "user": _public_user(user)}


@auth_router.post("/login")
async def login(body: LoginBody, request: Request):
    cid = get_correlation_id(request)
    email = body.email.lower()
    ident = f"{request.client.host if request.client else 'x'}:{email}"
    lock = await db.login_attempts.find_one({"identifier": ident})
    if lock and lock.get("count", 0) >= 5 and lock.get("locked_until", "") > now_iso():
        raise AppError("ACCOUNT_LOCKED", "Too many attempts. Try again in a few minutes.", 429)
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user["password_hash"]):
        await db.login_attempts.update_one({"identifier": ident},
            {"$inc": {"count": 1}, "$set": {"locked_until": now_iso()}}, upsert=True)
        raise AppError("INVALID_CREDENTIALS", "Incorrect email or password.", 401)
    await db.login_attempts.delete_one({"identifier": ident})
    await audit("LOGIN", actor_id=user["id"], actor_role=user["roles"][0], correlation_id=cid,
                entity_type="user", entity_id=user["id"])
    token = create_access_token(user["id"], email, user["roles"])
    return {"token": token, "user": _public_user(user)}


@auth_router.get("/me")
async def me(user: dict = Depends(get_current_user)):
    return {"user": user}


@auth_router.post("/logout")
async def logout(user: dict = Depends(get_current_user)):
    return {"ok": True}


@users_router.patch("/me")
async def update_me(body: dict, user: dict = Depends(get_current_user)):
    allowed = {k: v for k, v in body.items() if k in ("name", "phone", "language")}
    allowed["updated_at"] = now_iso()
    await db.users.update_one({"id": user["id"]}, {"$set": allowed})
    u = await db.users.find_one({"id": user["id"]}, {"_id": 0, "password_hash": 0})
    return {"user": u}
