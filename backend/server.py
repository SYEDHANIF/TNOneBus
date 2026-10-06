"""TN OneBus AI - FastAPI bootstrap. Modular routers under /api/v1."""
import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, APIRouter, Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.cors import CORSMiddleware
import os

from core import db, logger, now_iso, new_id, hash_password, verify_password, audit
import seed as seed_mod
import services as svc

from routes_auth import auth_router, users_router
from routes_booking import router as booking_router
from routes_journey import router as journey_router
from routes_safety import router as safety_router
from routes_portal import router as portal_router


async def ensure_indexes():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("id", unique=True)
    await db.trips.create_index([("origin", 1), ("destination", 1), ("departure", 1)])
    await db.trips.create_index("id", unique=True)
    await db.bookings.create_index("user_id")
    await db.bookings.create_index("pnr")
    await db.seat_holds.create_index("expires_at")
    await db.audit_events.create_index([("created_at", -1)])
    await db.login_attempts.create_index("identifier")


async def seed_privileged_users():
    """Admin/operator/safety/support accounts from env + fixed demo logins."""
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@onebus.tn.gov.in").lower()
    admin_pwd = os.environ.get("ADMIN_PASSWORD", "OneBus@2026")
    accounts = [
        (admin_email, admin_pwd, "Platform Admin", ["admin"]),
        ("operator@onebus.tn.gov.in", "Operator@2026", "SETC Operator", ["operator"]),
        ("safety@onebus.tn.gov.in", "Safety@2026", "Safety Officer", ["safety_officer"]),
        ("support@onebus.tn.gov.in", "Support@2026", "Support Agent", ["support"]),
    ]
    for email, pwd, name, roles in accounts:
        existing = await db.users.find_one({"email": email})
        if not existing:
            await db.users.insert_one({
                "id": new_id(), "email": email, "password_hash": hash_password(pwd), "name": name,
                "roles": roles, "language": "en", "status": "active", "mfa_enabled": "admin" in roles,
                "created_at": now_iso(), "updated_at": now_iso()})
        elif not verify_password(pwd, existing["password_hash"]):
            await db.users.update_one({"email": email}, {"$set": {"password_hash": hash_password(pwd), "roles": roles}})


async def hold_expiry_loop():
    while True:
        try:
            n = await svc.expire_holds()
            if n:
                logger.info(f"Expired {n} seat holds.")
            esc = await svc.escalate_overdue_refunds()
            if esc:
                logger.info(f"Escalated {esc} overdue refunds.")
        except Exception as e:
            logger.warning(f"hold expiry loop error: {e}")
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await ensure_indexes()
    await seed_mod.seed_all(force=False)
    await seed_privileged_users()
    task = asyncio.create_task(hold_expiry_loop())
    logger.info("TN OneBus AI backend ready.")
    yield
    task.cancel()


app = FastAPI(title="TN OneBus AI", version="1.1", lifespan=lifespan)

# health check (no version prefix)
health = APIRouter(prefix="/api")


@health.get("/")
async def root():
    return {"service": "TN OneBus AI", "status": "ok", "version": "1.1"}


api = APIRouter(prefix="/api/v1")
api.include_router(auth_router)
api.include_router(users_router)
api.include_router(booking_router)
api.include_router(journey_router)
api.include_router(safety_router)
api.include_router(portal_router)

app.include_router(health)
app.include_router(api)


@app.exception_handler(StarletteHTTPException)
async def http_exc_handler(request: Request, exc: StarletteHTTPException):
    detail = exc.detail
    if isinstance(detail, dict):
        body = {"error": detail}
    else:
        body = {"error": {"code": "ERROR", "message": str(detail)}}
    return JSONResponse(status_code=exc.status_code, content=body)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"error": {"code": "VALIDATION_ERROR",
                        "message": "Invalid input.", "fields": exc.errors()}})


app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Correlation-Id"],
)
