"""Operator portal, Government/Admin command center, Analytics, Audit, Demo Mode routers."""
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from typing import Optional

from core import db, new_id, now_iso, now_dt, get_current_user, require_roles, get_correlation_id, audit, AppError
import services as svc
import seed as seed_mod

router = APIRouter(tags=["portal"])


# ---------------- Operator Portal ----------------
@router.get("/operator/dashboard")
async def operator_dashboard(user: dict = Depends(require_roles("operator", "admin"))):
    total_trips = await db.trips.count_documents({"status": "active"})
    running = await db.trips.count_documents({"trip_status": "running"})
    delayed = await db.trips.count_documents({"delay_minutes": {"$gt": 0}, "trip_status": {"$in": ["running", "scheduled"]}})
    gps_offline = await db.trips.count_documents({"gps_status": "offline"})
    bookings = await db.bookings.count_documents({})
    return {"total_trips": total_trips, "running": running, "delayed": delayed,
            "gps_offline": gps_offline, "total_bookings": bookings}


@router.get("/operator/trips")
async def operator_trips(user: dict = Depends(require_roles("operator", "admin")),
                         status: Optional[str] = None, limit: int = 50):
    q = {}
    if status:
        q["trip_status"] = status
    trips = await db.trips.find(q, {"_id": 0, "seats": 0}).sort("departure", 1).to_list(limit)
    return {"trips": trips}


class DelayBody(BaseModel):
    trip_id: str
    delay_minutes: int


@router.post("/operator/trips/delay")
async def set_delay(body: DelayBody, request: Request, user: dict = Depends(require_roles("operator", "admin"))):
    cid = get_correlation_id(request)
    await db.trips.update_one({"id": body.trip_id}, {"$set": {"delay_minutes": body.delay_minutes, "updated_at": now_iso()}})
    trip = await db.trips.find_one({"id": body.trip_id}, {"_id": 0, "seats": 0})
    # notify booked passengers
    bks = await db.bookings.find({"trip_id": body.trip_id, "booking_state": "confirmed"}, {"_id": 0}).to_list(500)
    for b in bks:
        await svc.notify(b["user_id"], "trip_delay", f"Your bus {b['origin']}→{b['destination']} is delayed by {body.delay_minutes} min.", {"trip_id": body.trip_id})
    await audit("ADMIN_CHANGE", actor_id=user["id"], correlation_id=cid, entity_type="trip",
                entity_id=body.trip_id, metadata={"delay": body.delay_minutes})
    return {"trip": trip, "notified": len(bks)}


class CancelTripBody(BaseModel):
    trip_id: str


@router.post("/operator/trips/cancel-service")
async def cancel_service(body: CancelTripBody, request: Request, user: dict = Depends(require_roles("operator", "admin"))):
    cid = get_correlation_id(request)
    await db.trips.update_one({"id": body.trip_id}, {"$set": {"trip_status": "cancelled", "status": "cancelled", "updated_at": now_iso()}})
    bks = await db.bookings.find({"trip_id": body.trip_id, "booking_state": "confirmed"}, {"_id": 0}).to_list(500)
    for b in bks:
        await svc.notify(b["user_id"], "service_cancelled",
                         f"Service {b['origin']}→{b['destination']} cancelled. Full refund initiated & AI alternatives available.", {"trip_id": body.trip_id})
    await audit("ADMIN_CHANGE", actor_id=user["id"], correlation_id=cid, entity_type="trip",
                entity_id=body.trip_id, metadata={"event": "service_cancelled", "affected": len(bks)})
    return {"ok": True, "affected_bookings": len(bks)}


@router.get("/operator/gps-status")
async def gps_status(user: dict = Depends(require_roles("operator", "admin"))):
    vehicles = await db.vehicles.find({}, {"_id": 0}).to_list(200)
    offline = await db.trips.find({"gps_status": {"$in": ["offline", "stale"]}}, {"_id": 0, "seats": 0}).to_list(100)
    return {"vehicles": vehicles, "degraded_trips": offline}


# ---------------- Admin Controls (live-applied settings) ----------------
class SettingsBody(BaseModel):
    seat_hold_seconds: Optional[int] = None
    cancellation_rules: Optional[list] = None
    score_weights: Optional[dict] = None
    refund_sla_hours: Optional[int] = None
    geofence_meters: Optional[int] = None
    route_deviation_multiplier: Optional[float] = None
    unexpected_stop_minutes: Optional[int] = None


@router.get("/admin/settings")
async def get_admin_settings(user: dict = Depends(require_roles("admin"))):
    s = await svc.get_settings()
    return {"settings": s, "defaults": svc.DEFAULT_SETTINGS}


@router.put("/admin/settings")
async def update_admin_settings(body: SettingsBody, request: Request, user: dict = Depends(require_roles("admin"))):
    cid = get_correlation_id(request)
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    if not update:
        raise AppError("NO_CHANGES", "No settings supplied.", 400)
    update["updated_at"] = now_iso()
    await db.admin_settings.update_one({"id": "global"}, {"$set": update}, upsert=True)
    await audit("ADMIN_CHANGE", actor_id=user["id"], correlation_id=cid, entity_type="admin_settings",
                entity_id="global", metadata={"changed": list(update.keys())})
    return {"settings": await svc.get_settings()}


@router.post("/admin/settings/reset")
async def reset_admin_settings(request: Request, user: dict = Depends(require_roles("admin"))):
    cid = get_correlation_id(request)
    doc = dict(svc.DEFAULT_SETTINGS)
    doc["updated_at"] = now_iso()
    await db.admin_settings.update_one({"id": "global"}, {"$set": doc}, upsert=True)
    await audit("ADMIN_CHANGE", actor_id=user["id"], correlation_id=cid, entity_type="admin_settings",
                entity_id="global", metadata={"event": "reset_to_defaults"})
    return {"settings": await svc.get_settings()}


@router.get("/analytics/trends")
async def analytics_trends(user: dict = Depends(require_roles("admin")), days: int = 14):
    days = max(7, min(30, days))
    daily = await db.analytics_daily.find({}, {"_id": 0}).sort("date", 1).to_list(60)
    daily = daily[-days:]
    # Append a live "today" point computed from real data
    pays = await db.payment_transactions.find({}, {"_id": 0, "state": 1, "amount": 1}).to_list(5000)
    revenue_today = sum(p["amount"] for p in pays if p["state"] == "success")
    pay_rate = round(sum(1 for p in pays if p["state"] == "success") / len(pays) * 100, 1) if pays else 0
    on_time = await db.trips.count_documents({"delay_minutes": 0, "status": "active"})
    total_active = await db.trips.count_documents({"status": "active"})
    otp = round(on_time / total_active * 100, 1) if total_active else 0
    bookings_today = await db.bookings.count_documents({})
    incidents_today = await db.safety_incidents.count_documents({})
    today = now_dt().date().isoformat()
    live_point = {"date": today, "is_demo": False, "revenue": revenue_today, "bookings": bookings_today,
                  "payment_success_rate": pay_rate, "on_time_performance": otp, "safety_incidents": incidents_today}
    if daily and daily[-1]["date"] == today:
        daily[-1] = live_point
    else:
        daily.append(live_point)
    return {"series": daily, "note": "Historical points are synthesized demo data; the latest point is live."}


@router.get("/analytics/safety-forecast")
async def safety_forecast(user: dict = Depends(require_roles("admin", "safety_officer"))):
    return {"forecast": await svc.safety_forecast(),
            "note": "Advisory corridor risk from accumulated incident history — guidance, not an alarm."}


# ---------------- Operator Safety Input (operator submits, admin approves) ----------------
@router.get("/operator/boarding-points")
async def operator_boarding_points(user: dict = Depends(require_roles("operator", "admin"))):
    bps = await db.boarding_points.find({}, {"_id": 0}).to_list(400)
    return {"boarding_points": bps}


class BoardingSafetyBody(BaseModel):
    boarding_point_id: str
    well_lit: bool = False
    cctv: bool = False
    staffed: bool = False
    women_only_gate: bool = False
    note: Optional[str] = None


@router.post("/operator/boarding-safety")
async def submit_boarding_safety(body: BoardingSafetyBody, request: Request,
                                 user: dict = Depends(require_roles("operator", "admin"))):
    cid = get_correlation_id(request)
    bp = await db.boarding_points.find_one({"id": body.boarding_point_id}, {"_id": 0})
    if not bp:
        raise AppError("BP_NOT_FOUND", "Boarding point not found.", 404)
    safety = {"well_lit": body.well_lit, "cctv": body.cctv, "staffed": body.staffed,
              "women_only_gate": body.women_only_gate, "is_demo": True}
    safety["safety_level"] = svc.compute_safety_level(safety)
    sub = {"id": new_id(), "boarding_point_id": body.boarding_point_id, "boarding_point_name": bp.get("name"),
           "submitted_by": user["id"], "submitted_role": user["roles"][0], "note": body.note,
           "safety": safety, "state": "pending", "correlation_id": cid,
           "created_at": now_iso(), "updated_at": now_iso()}
    await db.boarding_safety_submissions.insert_one(sub)
    await audit("ADMIN_CHANGE", actor_id=user["id"], actor_role=user["roles"][0], correlation_id=cid,
                entity_type="boarding_safety_submission", entity_id=sub["id"], metadata={"event": "submitted", "bp": body.boarding_point_id})
    sub.pop("_id", None)
    return {"submission": sub}


@router.get("/admin/boarding-safety/pending")
async def pending_boarding_safety(user: dict = Depends(require_roles("admin"))):
    subs = await db.boarding_safety_submissions.find({"state": "pending"}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return {"submissions": subs}


@router.post("/admin/boarding-safety/{sub_id}/approve")
async def approve_boarding_safety(sub_id: str, request: Request, user: dict = Depends(require_roles("admin"))):
    cid = get_correlation_id(request)
    sub = await db.boarding_safety_submissions.find_one({"id": sub_id}, {"_id": 0})
    if not sub:
        raise AppError("SUBMISSION_NOT_FOUND", "Submission not found.", 404)
    await svc.apply_boarding_safety(sub["boarding_point_id"], sub["safety"])
    await db.boarding_safety_submissions.update_one({"id": sub_id},
        {"$set": {"state": "approved", "approved_by": user["id"], "updated_at": now_iso()}})
    await audit("ADMIN_CHANGE", actor_id=user["id"], correlation_id=cid, entity_type="boarding_point",
                entity_id=sub["boarding_point_id"], metadata={"event": "boarding_safety_approved", "submission": sub_id})
    return {"ok": True, "applied": sub["safety"]}


@router.post("/admin/boarding-safety/{sub_id}/reject")
async def reject_boarding_safety(sub_id: str, user: dict = Depends(require_roles("admin"))):
    await db.boarding_safety_submissions.update_one({"id": sub_id}, {"$set": {"state": "rejected", "updated_at": now_iso()}})
    return {"ok": True}


# ---------------- Government / Admin Command Center ----------------
@router.get("/admin/command-center")
async def command_center(user: dict = Depends(require_roles("admin"))):
    active_buses = await db.trips.count_documents({"trip_status": "running"})
    bookings_total = await db.bookings.count_documents({})
    confirmed = await db.bookings.count_documents({"booking_state": "confirmed"})
    cancelled_bk = await db.bookings.count_documents({"booking_state": "cancelled"})
    pays = await db.payment_transactions.find({}, {"_id": 0, "state": 1, "amount": 1}).to_list(5000)
    revenue = sum(p["amount"] for p in pays if p["state"] == "success")
    pay_success = sum(1 for p in pays if p["state"] == "success")
    pay_rate = round(pay_success / len(pays) * 100, 1) if pays else 0
    refunds = await db.refund_transactions.find({}, {"_id": 0}).to_list(5000)
    refund_backlog = sum(1 for r in refunds if r["state"] in ("initiated", "processing"))
    gps_offline = await db.trips.count_documents({"gps_status": "offline"})
    delayed = await db.trips.count_documents({"delay_minutes": {"$gt": 0}})
    on_time = await db.trips.count_documents({"delay_minutes": 0, "status": "active"})
    total_active = await db.trips.count_documents({"status": "active"})
    otp = round(on_time / total_active * 100, 1) if total_active else 0
    cancelled_services = await db.trips.count_documents({"trip_status": "cancelled"})
    support_open = await db.support_cases.count_documents({"state": {"$ne": "resolved"}})
    incidents = await db.safety_incidents.count_documents({})
    sos = await db.safety_incidents.count_documents({"type": "sos"})
    deviations = await db.route_deviation_events.count_documents({})
    stops = await db.unexpected_stop_events.count_documents({})
    ai_actions = await db.audit_events.count_documents({"action": {"$in": ["AI_ACTION", "AI_TOOL_CALL"]}})
    booking_rate = round(confirmed / bookings_total * 100, 1) if bookings_total else 0
    return {
        "active_buses": active_buses, "passenger_volume": confirmed, "booking_volume": bookings_total,
        "revenue": revenue, "payment_success_rate": pay_rate, "booking_success_rate": booking_rate,
        "refund_backlog": refund_backlog, "on_time_performance": otp, "cancelled_services": cancelled_services,
        "gps_offline_vehicles": gps_offline, "delayed_trips": delayed, "support_issues": support_open,
        "ai_usage": ai_actions, "safety_incidents": incidents, "sos": sos,
        "route_deviations": deviations, "unexpected_stops": stops,
    }


@router.get("/admin/operator-performance")
async def operator_performance(user: dict = Depends(require_roles("admin"))):
    ops = await db.operators.find({}, {"_id": 0}).to_list(100)
    out = []
    for op in ops:
        trips = await db.trips.count_documents({"operator_id": op["id"], "status": "active"})
        delayed = await db.trips.count_documents({"operator_id": op["id"], "delay_minutes": {"$gt": 0}})
        otp = round((1 - (delayed / trips)) * 100, 1) if trips else 100
        out.append({"operator": op["name"], "code": op["code"], "type": op["operator_type"],
                    "rating": op["rating"], "trips": trips, "on_time_pct": otp,
                    "is_synthetic_demo": op.get("is_synthetic_demo")})
    out.sort(key=lambda x: -x["on_time_pct"])
    return {"operators": out}


@router.get("/analytics/demand-forecast")
async def demand_forecast(user: dict = Depends(require_roles("admin"))):
    pipeline = [{"$group": {"_id": {"o": "$origin", "d": "$destination"}, "bookings": {"$sum": 1}}},
                {"$sort": {"bookings": -1}}, {"$limit": 10}]
    agg = await db.bookings.aggregate(pipeline).to_list(10)
    corridors = [{"route": f"{a['_id']['o']} → {a['_id']['d']}", "bookings": a["bookings"],
                  "forecast_next_week": int(a["bookings"] * 1.15) + 5} for a in agg]
    return {"top_corridors": corridors}


@router.get("/analytics/overview")
async def analytics_overview(user: dict = Depends(require_roles("admin"))):
    by_type = await db.trips.aggregate([{"$group": {"_id": "$operator_type", "count": {"$sum": 1}}}]).to_list(10)
    pay_states = await db.payment_transactions.aggregate([{"$group": {"_id": "$state", "count": {"$sum": 1}}}]).to_list(10)
    return {"trips_by_operator_type": by_type, "payments_by_state": pay_states}


# ---------------- Audit ----------------
@router.get("/audit")
async def list_audit(user: dict = Depends(require_roles("admin")), action: Optional[str] = None, limit: int = 100):
    q = {}
    if action:
        q["action"] = action
    items = await db.audit_events.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return {"events": items}


# ---------------- Demo Mode ----------------
@router.get("/demo/scenarios")
async def demo_scenarios():
    return {"scenarios": [
        {"id": 1, "title": "Tamil AI Search → Ticket → Live Tracking",
         "steps": ["AI search in Tamil", "Unified results + Journey Score", "Smart Seat", "UPI payment", "Ticket", "Live tracking + ETA", "Boarding navigation"]},
        {"id": 2, "title": "Payment Success → Booking Failure → Payment Rescue",
         "steps": ["Pay with 'pending' scenario", "Booking not created", "Run Payment Rescue", "Deterministic recovery → Ticket"]},
        {"id": 3, "title": "Bus Cancellation → AI Alternatives → Rebook/Refund",
         "steps": ["Operator cancels service", "Passenger notified", "AI finds alternatives", "Rebook or refund"]},
        {"id": 4, "title": "Safe Journey → Route Deviation → AI Safety Alert → Ops Review",
         "steps": ["Activate Safe Journey", "Add trusted contact + share trip", "Report route deviation", "Advisory review → Safety console"]},
    ]}


@router.post("/demo/reseed")
async def reseed(user: dict = Depends(require_roles("admin"))):
    result = await seed_mod.seed_all(force=True)
    await audit("ADMIN_CHANGE", actor_id=user["id"], entity_type="seed", metadata={"event": "reseed"})
    return {"ok": True, "result": result}
