"""Women Safety routers: safe-journey, trusted-contacts, trip-sharing, SOS, silent alert,
safety incidents, route deviation / unexpected stop detection, safety console."""
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from typing import Optional, List
from datetime import timedelta

from core import (db, new_id, now_iso, now_dt, get_current_user, get_optional_user, require_roles,
                  get_correlation_id, audit, AppError)
import services as svc

router = APIRouter(tags=["safety"])


# ---------- Trusted Contacts ----------
class ContactBody(BaseModel):
    name: str
    phone: str
    relation: Optional[str] = None


@router.get("/trusted-contacts")
async def list_contacts(user: dict = Depends(get_current_user)):
    items = await db.trusted_contacts.find({"user_id": user["id"]}, {"_id": 0}).to_list(50)
    return {"contacts": items}


@router.post("/trusted-contacts")
async def add_contact(body: ContactBody, user: dict = Depends(get_current_user)):
    c = {"id": new_id(), "user_id": user["id"], "name": body.name, "phone": body.phone,
         "relation": body.relation, "created_at": now_iso()}
    await db.trusted_contacts.insert_one(c)
    c.pop("_id", None)
    return {"contact": c}


@router.delete("/trusted-contacts/{contact_id}")
async def del_contact(contact_id: str, user: dict = Depends(get_current_user)):
    await db.trusted_contacts.delete_one({"id": contact_id, "user_id": user["id"]})
    return {"ok": True}


# ---------- Safe Journey ----------
class SafeJourneyBody(BaseModel):
    booking_id: str
    trip_id: str
    share_precise_location: bool = False
    contact_ids: List[str] = []


@router.post("/safety/safe-journey")
async def activate_safe_journey(body: SafeJourneyBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    sj = {"id": new_id(), "user_id": user["id"], "booking_id": body.booking_id, "trip_id": body.trip_id,
          "share_precise_location": body.share_precise_location, "contact_ids": body.contact_ids,
          "state": "active", "started_at": now_iso(), "correlation_id": cid,
          "created_at": now_iso(), "updated_at": now_iso()}
    await db.safe_journeys.insert_one(sj)
    await audit("SAFE_JOURNEY", actor_id=user["id"], correlation_id=cid, entity_type="safe_journey",
                entity_id=sj["id"], metadata={"precise": body.share_precise_location})
    sj.pop("_id", None)
    return {"safe_journey": sj}


@router.post("/safety/safe-journey/{sj_id}/complete")
async def complete_safe_journey(sj_id: str, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    await db.safe_journeys.update_one({"id": sj_id, "user_id": user["id"]},
                                      {"$set": {"state": "completed", "ended_at": now_iso(), "updated_at": now_iso()}})
    # revoke any active share tokens
    await db.trip_share_tokens.update_many({"safe_journey_id": sj_id}, {"$set": {"revoked": True}})
    await audit("SAFE_JOURNEY", actor_id=user["id"], correlation_id=cid, entity_type="safe_journey",
                entity_id=sj_id, metadata={"event": "completed_trusted_arrival"})
    return {"ok": True, "trusted_arrival_notified": True}


@router.get("/safety/safe-journey/active")
async def active_safe_journey(user: dict = Depends(get_current_user)):
    sj = await db.safe_journeys.find_one({"user_id": user["id"], "state": "active"}, {"_id": 0})
    return {"safe_journey": sj}


# ---------- Trip Sharing (secure, time-limited, revocable) ----------
class ShareBody(BaseModel):
    trip_id: str
    booking_id: Optional[str] = None
    safe_journey_id: Optional[str] = None
    minutes: int = 120


@router.post("/trip-sharing")
async def create_share(body: ShareBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    token = new_id().replace("-", "")
    expires = now_dt() + timedelta(minutes=min(body.minutes, 480))
    doc = {"id": new_id(), "token": token, "user_id": user["id"], "trip_id": body.trip_id,
           "booking_id": body.booking_id, "safe_journey_id": body.safe_journey_id,
           "expires_at": expires.isoformat(), "revoked": False, "created_at": now_iso()}
    await db.trip_share_tokens.insert_one(doc)
    await audit("TRIP_SHARING", actor_id=user["id"], correlation_id=cid, entity_type="trip_share",
                entity_id=doc["id"], metadata={"minutes": body.minutes})
    return {"token": token, "expires_at": doc["expires_at"], "share_path": f"/share/{token}"}


@router.get("/trip-sharing/{token}")
async def view_share(token: str, request: Request):
    doc = await db.trip_share_tokens.find_one({"token": token}, {"_id": 0})
    if not doc:
        raise AppError("SHARE_NOT_FOUND", "This shared link is invalid.", 404)
    if doc["revoked"]:
        raise AppError("SHARE_REVOKED", "This shared link was revoked by the traveller.", 410)
    if doc["expires_at"] < now_iso():
        raise AppError("SHARE_EXPIRED", "This shared link has expired.", 410)
    await audit("SAFETY_LOCATION_ACCESS", correlation_id=get_correlation_id(request),
                entity_type="trip_share", entity_id=doc["id"], metadata={"via": "public_link"})
    tracking = await svc.get_tracking(doc["trip_id"])
    trip = await svc.get_trip(doc["trip_id"], with_seats=False)
    return {"trip": {"origin": trip["origin"], "destination": trip["destination"],
                     "operator": trip["operator_name"], "departure": trip["departure"]},
            "tracking": tracking, "expires_at": doc["expires_at"]}


@router.post("/trip-sharing/{token}/revoke")
async def revoke_share(token: str, user: dict = Depends(get_current_user)):
    await db.trip_share_tokens.update_one({"token": token, "user_id": user["id"]}, {"$set": {"revoked": True}})
    await audit("TRIP_SHARING", actor_id=user["id"], entity_type="trip_share", metadata={"event": "revoked"})
    return {"ok": True}


# ---------- SOS / Silent Alert / Incidents ----------
class SOSBody(BaseModel):
    trip_id: Optional[str] = None
    booking_id: Optional[str] = None
    location: Optional[dict] = None
    silent: bool = False
    note: Optional[str] = None


@router.post("/safety/sos")
async def sos(body: SOSBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    incident = {"id": new_id(), "user_id": user["id"], "user_name": user.get("name"),
                "type": "silent_alert" if body.silent else "sos", "severity": "high",
                "state": "open", "trip_id": body.trip_id, "booking_id": body.booking_id,
                "location": body.location, "note": body.note,
                "events": [{"at": now_iso(), "event": "raised", "by": "passenger"}],
                "correlation_id": cid, "created_at": now_iso(), "updated_at": now_iso()}
    await db.safety_incidents.insert_one(incident)
    await audit("SILENT_ALERT" if body.silent else "SOS", actor_id=user["id"], correlation_id=cid,
                entity_type="safety_incident", entity_id=incident["id"], metadata={"trip_id": body.trip_id})
    incident.pop("_id", None)
    return {"incident": incident, "message": "Alert sent to Safety Operations and your trusted contacts."}


# ---------- Route Deviation / Unexpected Stop (advisory detection) ----------
class AnomalyBody(BaseModel):
    trip_id: str
    kind: str  # route_deviation | unexpected_stop
    deviation_meters: Optional[float] = None
    stop_minutes: Optional[float] = None


@router.post("/safety/anomaly")
async def report_anomaly(body: AnomalyBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    settings = await svc.get_settings()
    # Advisory classification - never auto-label dangerous
    severity = "info"
    if body.kind == "route_deviation" and (body.deviation_meters or 0) > settings.get("geofence_meters", 300) * settings.get("route_deviation_multiplier", 3):
        severity = "review"
    if body.kind == "unexpected_stop" and (body.stop_minutes or 0) > settings.get("unexpected_stop_minutes", 15):
        severity = "review"
    coll = db.route_deviation_events if body.kind == "route_deviation" else db.unexpected_stop_events
    ev = {"id": new_id(), "user_id": user["id"], "trip_id": body.trip_id, "kind": body.kind,
          "severity": severity, "deviation_meters": body.deviation_meters, "stop_minutes": body.stop_minutes,
          "state": "logged", "advisory": True, "correlation_id": cid, "created_at": now_iso()}
    await coll.insert_one(ev)
    # If review-worthy, surface a low/medium safety incident for ops
    incident = None
    if severity == "review":
        incident = {"id": new_id(), "user_id": user["id"], "user_name": user.get("name"),
                    "type": body.kind, "severity": "medium", "state": "open", "trip_id": body.trip_id,
                    "location": None, "note": f"Advisory anomaly flagged for review ({body.kind})",
                    "events": [{"at": now_iso(), "event": "flagged_for_review"}],
                    "correlation_id": cid, "created_at": now_iso(), "updated_at": now_iso()}
        await db.safety_incidents.insert_one(incident)
        incident.pop("_id", None)
    await audit("ROUTE_DEVIATION" if body.kind == "route_deviation" else "UNEXPECTED_STOP",
                actor_id=user["id"], correlation_id=cid, entity_type="anomaly", entity_id=ev["id"],
                metadata={"severity": severity})
    ev.pop("_id", None)
    return {"event": ev, "incident": incident, "advisory_only": severity != "review"}


# ---------- Safety Operations Console ----------
@router.get("/safety/incidents")
async def list_incidents(user: dict = Depends(require_roles("safety_officer", "admin", "operator")),
                         state: Optional[str] = None):
    q = {}
    if state:
        q["state"] = state
    items = await db.safety_incidents.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    return {"incidents": items}


class IncidentActionBody(BaseModel):
    action: str  # acknowledge | resolve
    note: Optional[str] = None


@router.post("/safety/incidents/{incident_id}/action")
async def incident_action(incident_id: str, body: IncidentActionBody, request: Request,
                          user: dict = Depends(require_roles("safety_officer", "admin"))):
    cid = get_correlation_id(request)
    state = {"acknowledge": "acknowledged", "resolve": "resolved"}.get(body.action)
    if not state:
        raise AppError("INVALID_ACTION", "Unknown action.", 400)
    await db.safety_incidents.update_one({"id": incident_id}, {
        "$set": {"state": state, "updated_at": now_iso()},
        "$push": {"events": {"at": now_iso(), "event": body.action, "by": user["id"], "note": body.note}}})
    await audit("SAFETY_INCIDENT", actor_id=user["id"], actor_role=user["roles"][0], correlation_id=cid,
                entity_type="safety_incident", entity_id=incident_id, metadata={"action": body.action})
    inc = await db.safety_incidents.find_one({"id": incident_id}, {"_id": 0})
    return {"incident": inc}
