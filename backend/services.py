"""TN OneBus AI - Service layer. Deterministic business logic; AI never writes DB directly."""
import math
from datetime import datetime, timezone, timedelta
from typing import Optional, List

from core import db, new_id, now_iso, now_dt, gen_pnr, audit, AppError, logger


# ---------------- Settings ----------------
DEFAULT_SETTINGS = {
    "id": "global",
    "seat_hold_seconds": 600,
    "cancellation_rules": [
        {"hours_before": 24, "refund_pct": 90}, {"hours_before": 6, "refund_pct": 50}, {"hours_before": 0, "refund_pct": 25}],
    "score_weights": {"operator": 0.4, "punctuality": 0.35, "gps": 0.25},
    "refund_sla_hours": 72,
    "geofence_meters": 300,
    "route_deviation_multiplier": 3,
    "unexpected_stop_minutes": 15,
}


async def get_settings() -> dict:
    s = await db.admin_settings.find_one({"id": "global"}, {"_id": 0})
    if not s:
        return dict(DEFAULT_SETTINGS)
    merged = dict(DEFAULT_SETTINGS)
    merged.update(s)
    return merged


# ---------------- Search ----------------
async def search_trips(origin: Optional[str] = None, destination: Optional[str] = None,
                       date: Optional[str] = None, operator_type: Optional[str] = None,
                       ac: Optional[bool] = None, seat_kind: Optional[str] = None,
                       women_friendly: Optional[bool] = None, sort: str = "departure",
                       limit: int = 60) -> List[dict]:
    q = {"status": "active", "trip_status": {"$in": ["scheduled", "running"]}}
    if origin:
        q["origin"] = {"$regex": f"^{origin}$", "$options": "i"}
    if destination:
        q["destination"] = {"$regex": f"^{destination}$", "$options": "i"}
    if operator_type:
        q["operator_type"] = operator_type
    if ac is not None:
        q["is_ac"] = ac
    if seat_kind:
        q["seat_kind"] = seat_kind
    if women_friendly:
        q["women_friendly"] = True
    if date:
        q["departure"] = {"$gte": date + "T00:00:00", "$lte": date + "T23:59:59+00:00"}
    trips = await db.trips.find(q, {"_id": 0, "seats": 0}).to_list(400)
    if sort == "fare":
        trips.sort(key=lambda t: t["min_fare"])
    elif sort == "score":
        trips.sort(key=lambda t: -t["reliability_score"])
    elif sort == "duration":
        trips.sort(key=lambda t: t["duration_minutes"])
    else:
        trips.sort(key=lambda t: t["departure"])
    return trips[:limit]


async def get_trip(trip_id: str, with_seats: bool = True) -> dict:
    proj = {"_id": 0} if with_seats else {"_id": 0, "seats": 0}
    t = await db.trips.find_one({"id": trip_id}, proj)
    if not t:
        raise AppError("TRIP_NOT_FOUND", "This trip is no longer available.", 404)
    return t


# ---------------- Journey Reliability Score ----------------
def compute_journey_score(trip: dict, weights: Optional[dict] = None) -> dict:
    w = weights or {"operator": 0.4, "punctuality": 0.35, "gps": 0.25}
    total = (w.get("operator", 0) + w.get("punctuality", 0) + w.get("gps", 0)) or 1
    wo, wp, wg = w.get("operator", 0) / total, w.get("punctuality", 0) / total, w.get("gps", 0) / total
    base = trip.get("reliability_score", 75)
    delay = trip.get("delay_minutes", 0)
    gps = trip.get("gps_status", "online")
    punctuality = max(0, 100 - delay * 1.5)
    gps_factor = {"online": 100, "stale": 70, "offline": 40}.get(gps, 70)
    score = round(wo * base + wp * punctuality + wg * gps_factor)
    score = max(0, min(100, score))
    band = "high" if score >= 80 else ("medium" if score >= 60 else "low")
    reasons = []
    reasons.append(f"Operator track record {int(base)}%")
    reasons.append("On schedule" if delay == 0 else f"Running +{delay} min")
    reasons.append(f"GPS {gps}")
    return {"score": score, "band": band, "reasons": reasons}


# ---------------- Smart Seat Advisor ----------------
def smart_seat_advice(trip: dict, prefer: str = "any", women_only: bool = False) -> List[dict]:
    seats = [s for s in trip.get("seats", []) if s["status"] == "available"]
    if women_only:
        seats = [s for s in seats if s["is_women_reserved"]]

    def score(s):
        v = 0
        if prefer == "window" and s["position"] == "window":
            v += 5
        if prefer == "aisle" and s["position"] == "aisle":
            v += 5
        if prefer == "lower" and s["deck"] == "lower":
            v += 5
        if prefer == "upper" and s["deck"] == "upper":
            v += 5
        if s["is_accessible"]:
            v += 1
        return -v, s["fare"]

    seats.sort(key=score)
    out = []
    for s in seats[:5]:
        why = []
        if s["position"] == "window":
            why.append("window view")
        if s["deck"] == "lower":
            why.append("easy boarding (lower)")
        if s["is_women_reserved"]:
            why.append("women-reserved")
        if s["is_accessible"]:
            why.append("accessible")
        out.append({"seat_no": s["seat_no"], "fare": s["fare"], "deck": s["deck"],
                    "position": s["position"], "reasons": why or ["good value"]})
    return out


# ---------------- Seat Hold ----------------
async def create_seat_hold(trip_id: str, seat_nos: List[str], user_id: str, correlation_id: str,
                           boarding_point_id: Optional[str] = None) -> dict:
    settings = await get_settings()
    hold_seconds = settings.get("seat_hold_seconds", 600)
    trip = await get_trip(trip_id, with_seats=True)
    bps = trip.get("boarding_points", [])
    boarding_point = next((b for b in bps if b.get("id") == boarding_point_id), None) or (bps[0] if bps else None)
    seats = {s["seat_no"]: s for s in trip["seats"]}
    for sn in seat_nos:
        s = seats.get(sn)
        if not s:
            raise AppError("SEAT_NOT_FOUND", f"Seat {sn} does not exist.", 404)
        if s["status"] == "booked":
            raise AppError("SEAT_UNAVAILABLE", f"Seat {sn} is already booked.", 409)
        if s["status"] == "held":
            raise AppError("SEAT_UNAVAILABLE", f"Seat {sn} is held by another passenger.", 409)
    hold_id = new_id()
    expires = now_dt() + timedelta(seconds=hold_seconds)
    # optimistic update: only flip seats still available
    res = await db.trips.update_one(
        {"id": trip_id, "version": trip["version"]},
        {"$set": {"updated_at": now_iso()}, "$inc": {"version": 1}},
    )
    if res.modified_count == 0:
        raise AppError("INVENTORY_CONFLICT", "Seat inventory changed, please retry.", 409)
    for sn in seat_nos:
        await db.trips.update_one(
            {"id": trip_id, "seats.seat_no": sn, "seats.status": "available"},
            {"$set": {"seats.$.status": "held", "seats.$.hold_id": hold_id}},
        )
    total = sum(seats[sn]["fare"] for sn in seat_nos)
    hold = {
        "id": hold_id, "trip_id": trip_id, "user_id": user_id, "seat_nos": seat_nos,
        "amount": total, "state": "active", "expires_at": expires.isoformat(),
        "boarding_point": boarding_point,
        "correlation_id": correlation_id, "created_at": now_iso(),
    }
    await db.seat_holds.insert_one(hold)
    await recompute_availability(trip_id)
    await audit("SEAT_HOLD", actor_id=user_id, correlation_id=correlation_id,
                entity_type="seat_hold", entity_id=hold_id, metadata={"seats": seat_nos, "trip_id": trip_id})
    hold.pop("_id", None)
    return hold


async def release_hold(hold_id: str, reason: str = "released"):
    hold = await db.seat_holds.find_one({"id": hold_id}, {"_id": 0})
    if not hold or hold["state"] != "active":
        return
    for sn in hold["seat_nos"]:
        await db.trips.update_one(
            {"id": hold["trip_id"], "seats.seat_no": sn, "seats.hold_id": hold_id},
            {"$set": {"seats.$.status": "available", "seats.$.hold_id": None}},
        )
    await db.seat_holds.update_one({"id": hold_id}, {"$set": {"state": reason, "updated_at": now_iso()}})
    await recompute_availability(hold["trip_id"])
    await audit("SEAT_RELEASE", actor_id=hold["user_id"], correlation_id=hold.get("correlation_id"),
                entity_type="seat_hold", entity_id=hold_id, metadata={"reason": reason})


async def expire_holds():
    now = now_iso()
    expired = await db.seat_holds.find({"state": "active", "expires_at": {"$lt": now}}, {"_id": 0}).to_list(500)
    for h in expired:
        await release_hold(h["id"], reason="expired")
    return len(expired)


async def recompute_availability(trip_id: str):
    trip = await db.trips.find_one({"id": trip_id}, {"_id": 0, "seats": 1})
    if trip:
        avail = sum(1 for s in trip["seats"] if s["status"] == "available")
        await db.trips.update_one({"id": trip_id}, {"$set": {"available_seats": avail, "updated_at": now_iso()}})


async def get_hold(hold_id: str) -> Optional[dict]:
    h = await db.seat_holds.find_one({"id": hold_id}, {"_id": 0})
    return h


# ---------------- Payment Sandbox + Recovery ----------------
# Deterministic outcomes for demo via method/scenario
def _simulate_gateway(method: str, scenario: str) -> str:
    if scenario in ("success", "fail", "pending", "timeout", "duplicate"):
        return scenario
    return "success"


async def process_payment(hold_id: str, user_id: str, method: str, scenario: str, correlation_id: str,
                          idempotency_key: Optional[str] = None) -> dict:
    idempotency_key = idempotency_key or new_id()
    existing = await db.payment_transactions.find_one({"idempotency_key": idempotency_key}, {"_id": 0})
    if existing:
        return {"payment": existing, "booking": await _booking_for_payment(existing["id"]), "idempotent_replay": True}

    hold = await get_hold(hold_id)
    if not hold:
        raise AppError("SEAT_HOLD_EXPIRED", "Your seat hold has expired. Please select seats again.", 409)
    if hold["state"] != "active":
        raise AppError("SEAT_HOLD_EXPIRED", "Your seat hold is no longer active.", 409)
    if datetime.fromisoformat(hold["expires_at"]) < now_dt():
        await release_hold(hold_id, "expired")
        raise AppError("SEAT_HOLD_EXPIRED", "Your seat hold has expired. Please select seats again.", 409)

    gw_result = _simulate_gateway(method, scenario)
    pay_state = {"success": "success", "fail": "failed", "pending": "pending",
                 "timeout": "unknown", "duplicate": "success"}[gw_result]
    pay = {
        "id": new_id(), "hold_id": hold_id, "user_id": user_id, "trip_id": hold["trip_id"],
        "amount": hold["amount"], "method": method, "scenario": gw_result,
        "gateway_ref": "SANDBOX-" + new_id()[:10], "state": pay_state,
        "idempotency_key": idempotency_key, "correlation_id": correlation_id,
        "created_at": now_iso(), "updated_at": now_iso(),
    }
    await db.payment_transactions.insert_one(pay)
    await audit("PAYMENT", actor_id=user_id, correlation_id=correlation_id,
                entity_type="payment", entity_id=pay["id"], metadata={"state": pay_state, "scenario": gw_result})
    pay.pop("_id", None)

    booking = None
    if gw_result == "success":
        booking = await _create_booking_from_hold(hold, pay, user_id, correlation_id)
    elif gw_result == "duplicate":
        booking = await _create_booking_from_hold(hold, pay, user_id, correlation_id)
        # record duplicate detection
        await db.payment_reconciliation.insert_one({
            "id": new_id(), "payment_id": pay["id"], "type": "duplicate_detected",
            "resolution": "ignored_duplicate", "created_at": now_iso(),
        }) if hasattr(db, "payment_reconciliation") else None
    # pending / unknown / failed -> no booking yet (recovery handles)
    return {"payment": pay, "booking": booking, "idempotent_replay": False}


async def _booking_for_payment(payment_id: str):
    return await db.bookings.find_one({"payment_id": payment_id}, {"_id": 0})


async def _create_booking_from_hold(hold: dict, pay: dict, user_id: str, correlation_id: str, passengers=None) -> dict:
    trip = await get_trip(hold["trip_id"], with_seats=True)
    # confirm seats are still held by this hold
    for sn in hold["seat_nos"]:
        seat = next((s for s in trip["seats"] if s["seat_no"] == sn), None)
        if not seat or seat["hold_id"] != hold["id"]:
            raise AppError("SEAT_UNAVAILABLE", "Seats were released before confirmation.", 409)
    bid = new_id()
    pnr = gen_pnr()
    passengers = passengers or hold.get("passengers") or [
        {"name": "Passenger", "age": 30, "gender": "other", "seat_no": sn} for sn in hold["seat_nos"]]
    for sn in hold["seat_nos"]:
        await db.trips.update_one(
            {"id": hold["trip_id"], "seats.seat_no": sn},
            {"$set": {"seats.$.status": "booked", "seats.$.booking_id": bid, "seats.$.hold_id": None}},
        )
    await db.seat_holds.update_one({"id": hold["id"]}, {"$set": {"state": "consumed", "updated_at": now_iso()}})
    await recompute_availability(hold["trip_id"])
    booking = {
        "id": bid, "pnr": pnr, "user_id": user_id, "trip_id": trip["id"],
        "operator_name": trip["operator_name"], "origin": trip["origin"], "destination": trip["destination"],
        "departure": trip["departure"], "arrival": trip["arrival"],
        "seats": hold["seat_nos"], "seat_kind": trip["seat_kind"], "layout_label_en": trip["layout_label_en"],
        "passengers": passengers,
        "boarding_point": hold.get("boarding_point") or (trip["boarding_points"][0] if trip.get("boarding_points") else None),
        "amount": hold["amount"], "payment_id": pay["id"], "payment_state": pay["state"],
        "booking_state": "confirmed", "status": "active", "version": 1,
        "correlation_id": correlation_id, "created_at": now_iso(), "updated_at": now_iso(),
    }
    await db.bookings.insert_one(booking)
    await db.payment_transactions.update_one({"id": pay["id"]}, {"$set": {"booking_id": bid}})
    await db.tickets.insert_one({
        "id": new_id(), "booking_id": bid, "pnr": pnr, "user_id": user_id,
        "qr_payload": f"ONEBUS|{pnr}|{trip['id']}", "status": "valid", "created_at": now_iso(),
    })
    await notify(user_id, "booking_confirmed", f"Booking confirmed - PNR {pnr}", {"booking_id": bid, "pnr": pnr})
    await audit("BOOKING", actor_id=user_id, correlation_id=correlation_id,
                entity_type="booking", entity_id=bid, metadata={"pnr": pnr, "seats": hold["seat_nos"]})
    await audit("TICKET", actor_id=user_id, correlation_id=correlation_id, entity_type="ticket", entity_id=bid)
    booking.pop("_id", None)
    return booking


async def payment_recovery(payment_id: str, user_id: str, correlation_id: str) -> dict:
    """Deterministic rules engine: reconcile payment vs booking vs hold."""
    pay = await db.payment_transactions.find_one({"id": payment_id}, {"_id": 0})
    if not pay:
        raise AppError("PAYMENT_NOT_FOUND", "Payment not found.", 404)
    booking = await db.bookings.find_one({"payment_id": payment_id}, {"_id": 0})
    hold = await get_hold(pay.get("hold_id")) if pay.get("hold_id") else None

    steps = []
    steps.append({"step": "check_gateway", "result": pay["state"]})
    steps.append({"step": "check_booking", "result": "found" if booking else "missing"})
    steps.append({"step": "check_seat_hold", "result": hold["state"] if hold else "none"})

    action = "none"
    outcome_booking = booking
    # Rules:
    if booking:
        action = "already_confirmed"
    elif pay["state"] in ("success",):
        # payment success but no booking -> try recover if seats still holdable
        if hold and hold["state"] == "active" and datetime.fromisoformat(hold["expires_at"]) > now_dt():
            outcome_booking = await _create_booking_from_hold(hold, pay, user_id, correlation_id)
            action = "recovered_booking"
        else:
            await _initiate_refund(pay, user_id, correlation_id, reason="payment_success_booking_failed")
            action = "initiated_refund"
    elif pay["state"] == "unknown":
        # resolve to failed after verification; refund if money captured (assume captured for demo)
        await db.payment_transactions.update_one({"id": payment_id}, {"$set": {"state": "failed", "updated_at": now_iso()}})
        action = "resolved_failed_no_charge"
    elif pay["state"] == "pending":
        # mark success and create booking (simulating async confirmation)
        await db.payment_transactions.update_one({"id": payment_id}, {"$set": {"state": "success", "updated_at": now_iso()}})
        pay["state"] = "success"
        if hold and hold["state"] == "active":
            outcome_booking = await _create_booking_from_hold(hold, pay, user_id, correlation_id)
            action = "recovered_booking"
        else:
            await _initiate_refund(pay, user_id, correlation_id, reason="pending_hold_expired")
            action = "initiated_refund"
    elif pay["state"] == "failed":
        action = "no_action_failed"

    rec = {
        "id": new_id(), "payment_id": payment_id, "user_id": user_id, "steps": steps,
        "action": action, "correlation_id": correlation_id, "created_at": now_iso(),
    }
    await db.payment_reconciliation.insert_one(rec)
    await audit("PAYMENT_RECOVERY", actor_id=user_id, correlation_id=correlation_id,
                entity_type="payment", entity_id=payment_id, metadata={"action": action})
    rec.pop("_id", None)
    return {"reconciliation": rec, "booking": outcome_booking, "payment": await db.payment_transactions.find_one({"id": payment_id}, {"_id": 0})}


# ---------------- Cancellation + Refund ----------------
async def cancellation_quote(booking_id: str, user_id: str) -> dict:
    booking = await db.bookings.find_one({"id": booking_id, "user_id": user_id}, {"_id": 0})
    if not booking:
        raise AppError("BOOKING_NOT_FOUND", "Booking not found.", 404)
    if booking["booking_state"] in ("cancelled", "completed"):
        raise AppError("CANCELLATION_NOT_ALLOWED", f"Booking is {booking['booking_state']} and cannot be cancelled.", 409)
    settings = await get_settings()
    dep = datetime.fromisoformat(booking["departure"])
    hours = (dep - now_dt()).total_seconds() / 3600
    pct = 0
    for rule in sorted(settings["cancellation_rules"], key=lambda r: -r["hours_before"]):
        if hours >= rule["hours_before"]:
            pct = rule["refund_pct"]
            break
    else:
        pct = settings["cancellation_rules"][-1]["refund_pct"]
    refund_amount = round(booking["amount"] * pct / 100, 0)
    return {"booking_id": booking_id, "amount_paid": booking["amount"], "hours_before_departure": round(hours, 1),
            "refund_pct": pct, "refund_amount": refund_amount, "cancellation_fee": round(booking["amount"] - refund_amount, 0)}


async def cancel_booking(booking_id: str, user_id: str, correlation_id: str) -> dict:
    quote = await cancellation_quote(booking_id, user_id)
    booking = await db.bookings.find_one({"id": booking_id, "user_id": user_id}, {"_id": 0})
    # release seats
    for sn in booking["seats"]:
        await db.trips.update_one(
            {"id": booking["trip_id"], "seats.seat_no": sn},
            {"$set": {"seats.$.status": "available", "seats.$.booking_id": None}},
        )
    await recompute_availability(booking["trip_id"])
    await db.bookings.update_one({"id": booking_id}, {"$set": {"booking_state": "cancelled", "updated_at": now_iso()}, "$inc": {"version": 1}})
    await db.tickets.update_one({"booking_id": booking_id}, {"$set": {"status": "cancelled"}})
    cancellation = {
        "id": new_id(), "booking_id": booking_id, "user_id": user_id,
        "refund_pct": quote["refund_pct"], "refund_amount": quote["refund_amount"],
        "fee": quote["cancellation_fee"], "correlation_id": correlation_id, "created_at": now_iso(),
    }
    await db.cancellations.insert_one(cancellation)
    refund = None
    if quote["refund_amount"] > 0:
        breakdown = [
            {"label": "Fare paid", "amount": quote["amount_paid"]},
            {"label": f"Cancellation fee ({100 - quote['refund_pct']}%)", "amount": -quote["cancellation_fee"]},
            {"label": "Refund due", "amount": quote["refund_amount"]},
        ]
        rtype = "partial" if quote["refund_amount"] < quote["amount_paid"] else "full"
        refund = await _initiate_refund({"id": booking.get("payment_id"), "amount": quote["refund_amount"]},
                                        user_id, correlation_id, reason="cancellation", booking_id=booking_id,
                                        breakdown=breakdown, refund_type=rtype)
    await notify(user_id, "booking_cancelled", f"Booking cancelled. Refund ₹{quote['refund_amount']} initiated.", {"booking_id": booking_id})
    await audit("CANCELLATION", actor_id=user_id, correlation_id=correlation_id,
                entity_type="booking", entity_id=booking_id, metadata=quote)
    cancellation.pop("_id", None)
    return {"cancellation": cancellation, "refund": refund}


REASON_SLA_HOURS = {
    "cancellation": 72, "payment_success_booking_failed": 24,
    "pending_hold_expired": 24, "service_cancelled": 48,
}


def compute_safety_level(s: dict) -> str:
    pts = sum([bool(s.get("well_lit")), bool(s.get("cctv")), bool(s.get("staffed")), bool(s.get("women_only_gate"))])
    return "high" if pts >= 3 else ("moderate" if pts == 2 else "basic")


async def apply_boarding_safety(bp_id: str, safety: dict):
    """Propagate an approved boarding-point safety update across all embedded copies."""
    await db.boarding_points.update_one({"id": bp_id}, {"$set": {"safety": safety}})
    await db.routes.update_one({"boarding_points.id": bp_id}, {"$set": {"boarding_points.$.safety": safety}})
    await db.trips.update_many({"boarding_points.id": bp_id},
                               {"$set": {"boarding_points.$[e].safety": safety}},
                               array_filters=[{"e.id": bp_id}])


async def safety_forecast() -> list:
    """Corridor-level safety risk from accumulated incident history (advisory, not an alarm)."""
    from collections import defaultdict
    incidents = await db.safety_incidents.find({}, {"_id": 0, "trip_id": 1, "created_at": 1, "severity": 1}).to_list(5000)
    trip_ids = list({i.get("trip_id") for i in incidents if i.get("trip_id")})
    trips = await db.trips.find({"id": {"$in": trip_ids}}, {"_id": 0, "id": 1, "origin": 1, "destination": 1}).to_list(5000)
    tmap = {t["id"]: f'{t["origin"]} → {t["destination"]}' for t in trips}
    cutoff = (now_dt() - timedelta(days=3)).isoformat()
    agg = defaultdict(lambda: {"total": 0, "recent": 0, "high": 0})
    for i in incidents:
        c = tmap.get(i.get("trip_id"))
        if not c:
            continue
        agg[c]["total"] += 1
        if i.get("created_at", "") >= cutoff:
            agg[c]["recent"] += 1
        if i.get("severity") == "high":
            agg[c]["high"] += 1
    out = []
    for c, v in agg.items():
        risk = v["total"] + v["recent"] * 1.5 + v["high"] * 1.0
        band = "elevated" if risk >= 6 else ("watch" if risk >= 3 else "normal")
        trend = "rising" if v["recent"] > max(1, v["total"] / 3) else "stable"
        out.append({"corridor": c, "incidents": v["total"], "recent_72h": v["recent"],
                    "high_severity": v["high"], "risk_score": round(risk, 1), "band": band, "trend": trend})
    out.sort(key=lambda x: -x["risk_score"])
    return out[:10]


async def _initiate_refund(pay: dict, user_id: str, correlation_id: str, reason: str, booking_id: Optional[str] = None,
                           breakdown: Optional[list] = None, refund_type: str = "full") -> dict:
    settings = await get_settings()
    sla_hours = REASON_SLA_HOURS.get(reason, settings.get("refund_sla_hours", 72))
    created = now_dt()
    refund = {
        "id": new_id(), "booking_id": booking_id, "payment_id": pay.get("id"), "user_id": user_id,
        "amount": pay.get("amount", 0), "state": "initiated", "reason": reason,
        "refund_type": refund_type, "breakdown": breakdown or [],
        "sla_hours": sla_hours, "promised_by": (created + timedelta(hours=sla_hours)).isoformat(),
        "escalated": False, "support_case_id": None,
        "correlation_id": correlation_id, "created_at": now_iso(), "updated_at": now_iso(),
    }
    await db.refund_transactions.insert_one(refund)
    await audit("REFUND", actor_id=user_id, correlation_id=correlation_id,
                entity_type="refund", entity_id=refund["id"], metadata={"reason": reason, "amount": refund["amount"]})
    refund.pop("_id", None)
    return refund


def refund_with_status(r: dict) -> dict:
    """Attach derived on-time/overdue status for the Refund Assistant."""
    r = dict(r)
    overdue = False
    if r.get("state") != "completed" and r.get("promised_by"):
        try:
            overdue = datetime.fromisoformat(r["promised_by"]) < now_dt()
        except Exception:
            overdue = False
    stages = ["initiated", "processing", "completed"]
    r["stage_index"] = stages.index(r["state"]) if r.get("state") in stages else 0
    r["overdue"] = overdue
    r["on_time"] = not overdue
    return r


async def escalate_overdue_refunds() -> int:
    """Auto-raise + escalate a support case for any refund past its promised time (Refund Assistant)."""
    now = now_iso()
    overdue = await db.refund_transactions.find(
        {"state": {"$in": ["initiated", "processing"]}, "escalated": {"$ne": True},
         "promised_by": {"$lt": now}}, {"_id": 0}).to_list(200)
    for r in overdue:
        case = {
            "id": new_id(), "user_id": r["user_id"], "category": "refund",
            "subject": f"Overdue refund ₹{r.get('amount')} needs attention",
            "description": f"Refund {r['id']} (reason: {r.get('reason')}) passed its {r.get('sla_hours')}h SLA promised by {r.get('promised_by')}.",
            "priority": "high", "state": "escalated", "escalated": True, "auto_raised": True,
            "refund_id": r["id"], "booking_id": r.get("booking_id"),
            "events": [{"at": now_iso(), "event": "auto_escalated_sla_breach"}],
            "created_at": now_iso(), "updated_at": now_iso(),
        }
        await db.support_cases.insert_one(case)
        await db.refund_transactions.update_one({"id": r["id"]},
            {"$set": {"escalated": True, "support_case_id": case["id"], "updated_at": now_iso()}})
        await notify(r["user_id"], "refund_escalated",
                     f"Your refund of ₹{r.get('amount')} is taking longer than promised. We've escalated it to our support team.", {"refund_id": r["id"]})
        await audit("SUPPORT_ACTION", actor_id=r["user_id"], correlation_id=r.get("correlation_id"),
                    entity_type="support_case", entity_id=case["id"], metadata={"event": "refund_sla_escalation", "refund_id": r["id"]})
    return len(overdue)


async def advance_refund(refund_id: str) -> dict:
    r = await db.refund_transactions.find_one({"id": refund_id}, {"_id": 0})
    if not r:
        raise AppError("REFUND_NOT_FOUND", "Refund not found.", 404)
    nxt = {"initiated": "processing", "processing": "completed", "completed": "completed"}[r["state"]]
    await db.refund_transactions.update_one({"id": refund_id}, {"$set": {"state": nxt, "updated_at": now_iso()}})
    r["state"] = nxt
    return r


# ---------------- Tracking + ETA ----------------
async def get_tracking(trip_id: str) -> dict:
    trip = await get_trip(trip_id, with_seats=False)
    gps = trip.get("gps_status", "online")
    pos = trip.get("current_position")
    last = await db.gps_events.find_one({"trip_id": trip_id}, {"_id": 0}, sort=[("recorded_at", -1)])
    return {
        "trip_id": trip_id, "gps_status": gps, "position": pos,
        "origin_coord": trip["origin_coord"], "dest_coord": trip["dest_coord"],
        "progress": trip.get("progress", 0), "trip_status": trip.get("trip_status"),
        "delay_minutes": trip.get("delay_minutes", 0),
        "speed_kmph": last["speed_kmph"] if last else None,
        "last_updated": last["recorded_at"] if last else trip.get("updated_at"),
        "boarding_points": trip.get("boarding_points", []),
    }


async def get_eta(trip_id: str) -> dict:
    trip = await get_trip(trip_id, with_seats=False)
    if trip.get("gps_status") == "offline":
        return {"trip_id": trip_id, "eta_available": False, "reason": "GPS_OFFLINE",
                "message": "Live ETA unavailable - GPS offline. Showing scheduled arrival.",
                "scheduled_arrival": trip["arrival"]}
    progress = trip.get("progress", 0)
    remaining = (1 - progress) * trip["distance_km"]
    speed = 50
    base_eta_min = int(remaining / speed * 60) + trip.get("delay_minutes", 0)
    eta_time = now_dt() + timedelta(minutes=base_eta_min)
    return {"trip_id": trip_id, "eta_available": True, "estimated": True,
            "remaining_km": round(remaining, 1), "eta_minutes": base_eta_min,
            "eta_time": eta_time.isoformat(), "scheduled_arrival": trip["arrival"],
            "confidence": "high" if trip.get("gps_status") == "online" else "low",
            "stale": trip.get("gps_status") == "stale"}


async def simulate_gps_tick(trip_id: str) -> dict:
    """Advance a running trip's position - used by GPS simulation."""
    trip = await db.trips.find_one({"id": trip_id}, {"_id": 0})
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    progress = min(1.0, trip.get("progress", 0) + 0.04)
    o = trip["origin_coord"]
    d = trip["dest_coord"]
    pos = [round(o[0] + (d[0] - o[0]) * progress, 5), round(o[1] + (d[1] - o[1]) * progress, 5)]
    status = "running" if progress < 1 else "completed"
    await db.trips.update_one({"id": trip_id}, {"$set": {
        "progress": round(progress, 3), "current_position": pos, "trip_status": status, "updated_at": now_iso()}})
    await db.gps_events.insert_one({
        "id": new_id(), "trip_id": trip_id, "vehicle_id": trip.get("vehicle_id"),
        "lat": pos[0], "lon": pos[1], "speed_kmph": 55, "heading": 180,
        "recorded_at": now_iso(), "gps_status": "online", "created_at": now_iso()})
    return {"progress": round(progress, 3), "position": pos, "trip_status": status}


# ---------------- Notifications ----------------
async def notify(user_id: str, ntype: str, message: str, data: Optional[dict] = None):
    await db.notifications.insert_one({
        "id": new_id(), "user_id": user_id, "type": ntype, "message": message,
        "data": data or {}, "read": False, "created_at": now_iso(),
    })


# ---------------- Safety ----------------
def haversine_m(a, b):
    R = 6371000.0
    lat1, lon1, lat2, lon2 = map(math.radians, [a[0], a[1], b[0], b[1]])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    x = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * R * math.atan2(math.sqrt(x), math.sqrt(1 - x))
