"""Booking domain routers: search, operators, routes, trips, seats, seat-holds, bookings,
tickets, payments, refunds, cancellations, boarding-points, notifications."""
from fastapi import APIRouter, Depends, Request, Query
from pydantic import BaseModel
from typing import Optional, List

from core import db, get_current_user, get_correlation_id, audit, AppError, now_iso
import services as svc

router = APIRouter(tags=["booking"])


# ---------- Search ----------
@router.get("/search")
async def search(request: Request, origin: Optional[str] = None, destination: Optional[str] = None,
                 date: Optional[str] = None, operator_type: Optional[str] = None, ac: Optional[bool] = None,
                 seat_kind: Optional[str] = None, women_friendly: Optional[bool] = None, sort: str = "departure"):
    cid = get_correlation_id(request)
    trips = await svc.search_trips(origin, destination, date, operator_type, ac, seat_kind, women_friendly, sort)
    await audit("SEARCH", correlation_id=cid, entity_type="search",
                metadata={"origin": origin, "destination": destination, "results": len(trips)})
    for t in trips:
        t["journey_score"] = svc.compute_journey_score(t)
    return {"count": len(trips), "results": trips, "correlation_id": cid}


@router.get("/operators")
async def list_operators():
    ops = await db.operators.find({"status": "active"}, {"_id": 0}).to_list(100)
    return {"operators": ops}


@router.get("/routes")
async def list_routes(corridor_only: bool = False):
    q = {"status": "active"}
    if corridor_only:
        q["is_corridor"] = True
    routes = await db.routes.find(q, {"_id": 0}).to_list(200)
    return {"routes": routes}


@router.get("/trips/{trip_id}")
async def trip_details(trip_id: str):
    t = await svc.get_trip(trip_id, with_seats=True)
    t["journey_score"] = svc.compute_journey_score(t)
    return {"trip": t}


@router.get("/trips/{trip_id}/score")
async def trip_score(trip_id: str):
    t = await svc.get_trip(trip_id, with_seats=False)
    return svc.compute_journey_score(t)


# ---------- Seats ----------
@router.get("/seats/{trip_id}")
async def seats(trip_id: str):
    t = await svc.get_trip(trip_id, with_seats=True)
    return {"trip_id": trip_id, "layout_type": t["layout_type"], "seat_kind": t["seat_kind"],
            "seats": t["seats"], "available": t["available_seats"]}


@router.get("/seats/{trip_id}/advice")
async def seat_advice(trip_id: str, prefer: str = "any", women_only: bool = False):
    t = await svc.get_trip(trip_id, with_seats=True)
    return {"advice": svc.smart_seat_advice(t, prefer, women_only)}


# ---------- Seat Holds ----------
class HoldBody(BaseModel):
    trip_id: str
    seat_nos: List[str]
    passengers: Optional[List[dict]] = None
    boarding_point_id: Optional[str] = None


@router.post("/seat-holds")
async def create_hold(body: HoldBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    if not body.seat_nos:
        raise AppError("NO_SEATS", "Please select at least one seat.", 400)
    hold = await svc.create_seat_hold(body.trip_id, body.seat_nos, user["id"], cid, body.boarding_point_id)
    if body.passengers:
        await db.seat_holds.update_one({"id": hold["id"]}, {"$set": {"passengers": body.passengers}})
        hold["passengers"] = body.passengers
    return {"hold": hold}


@router.get("/seat-holds/{hold_id}")
async def get_hold(hold_id: str, user: dict = Depends(get_current_user)):
    h = await svc.get_hold(hold_id)
    if not h:
        raise AppError("HOLD_NOT_FOUND", "Seat hold not found.", 404)
    return {"hold": h}


@router.delete("/seat-holds/{hold_id}")
async def cancel_hold(hold_id: str, user: dict = Depends(get_current_user)):
    await svc.release_hold(hold_id, "released")
    return {"ok": True}


# ---------- Payments ----------
class PaymentBody(BaseModel):
    hold_id: str
    method: str = "upi"
    scenario: str = "success"  # success|fail|pending|timeout|duplicate
    idempotency_key: Optional[str] = None


@router.post("/payments")
async def pay(body: PaymentBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    result = await svc.process_payment(body.hold_id, user["id"], body.method, body.scenario, cid, body.idempotency_key)
    return result


@router.get("/payments/{payment_id}")
async def payment_status(payment_id: str, user: dict = Depends(get_current_user)):
    p = await db.payment_transactions.find_one({"id": payment_id, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise AppError("PAYMENT_NOT_FOUND", "Payment not found.", 404)
    return {"payment": p}


class RecoveryBody(BaseModel):
    payment_id: str


@router.post("/payments/recover")
async def recover(body: RecoveryBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    return await svc.payment_recovery(body.payment_id, user["id"], cid)


# ---------- Bookings ----------
@router.get("/bookings")
async def my_bookings(user: dict = Depends(get_current_user), state: Optional[str] = None):
    q = {"user_id": user["id"]}
    if state:
        q["booking_state"] = state
    bookings = await db.bookings.find(q, {"_id": 0}).sort("departure", -1).to_list(100)
    return {"bookings": bookings}


@router.get("/bookings/{booking_id}")
async def booking_detail(booking_id: str, user: dict = Depends(get_current_user)):
    b = await db.bookings.find_one({"id": booking_id, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise AppError("BOOKING_NOT_FOUND", "Booking not found.", 404)
    return {"booking": b}


# ---------- Tickets ----------
@router.get("/tickets/{booking_id}")
async def ticket(booking_id: str, user: dict = Depends(get_current_user)):
    b = await db.bookings.find_one({"id": booking_id, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise AppError("BOOKING_NOT_FOUND", "Booking not found.", 404)
    t = await db.tickets.find_one({"booking_id": booking_id}, {"_id": 0})
    return {"ticket": t, "booking": b}


# ---------- Cancellations + Refunds ----------
@router.get("/cancellations/quote/{booking_id}")
async def cancel_quote(booking_id: str, user: dict = Depends(get_current_user)):
    return await svc.cancellation_quote(booking_id, user["id"])


class CancelBody(BaseModel):
    booking_id: str
    confirm: bool = False


@router.post("/cancellations")
async def cancel(body: CancelBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    if not body.confirm:
        raise AppError("CONFIRMATION_REQUIRED", "Please confirm cancellation.", 400)
    return await svc.cancel_booking(body.booking_id, user["id"], cid)


@router.get("/refunds")
async def my_refunds(user: dict = Depends(get_current_user)):
    refunds = await db.refund_transactions.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    refunds = [svc.refund_with_status(r) for r in refunds]
    return {"refunds": refunds, "overdue": sum(1 for r in refunds if r["overdue"])}


@router.post("/refunds/{refund_id}/advance")
async def advance_refund(refund_id: str, user: dict = Depends(get_current_user)):
    return {"refund": await svc.advance_refund(refund_id)}


# ---------- Boarding points ----------
@router.get("/boarding-points/{trip_id}")
async def boarding_points(trip_id: str):
    t = await svc.get_trip(trip_id, with_seats=False)
    return {"boarding_points": t.get("boarding_points", [])}


# ---------- Notifications ----------
@router.get("/notifications")
async def notifications(user: dict = Depends(get_current_user)):
    items = await db.notifications.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return {"notifications": items, "unread": sum(1 for i in items if not i.get("read"))}


@router.post("/notifications/read")
async def mark_read(user: dict = Depends(get_current_user)):
    await db.notifications.update_many({"user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}
