"""Tracking, ETA, AI chat/search, Support routers."""
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from typing import Optional

from core import db, new_id, now_iso, get_current_user, get_correlation_id, audit, AppError
import services as svc
import ai_agent

router = APIRouter(tags=["journey"])


# ---------- Tracking + ETA ----------
@router.get("/tracking/{trip_id}")
async def tracking(trip_id: str):
    return await svc.get_tracking(trip_id)


@router.post("/tracking/{trip_id}/tick")
async def tracking_tick(trip_id: str, user: dict = Depends(get_current_user)):
    return await svc.simulate_gps_tick(trip_id)


@router.get("/eta/{trip_id}")
async def eta(trip_id: str):
    return await svc.get_eta(trip_id)


# ---------- AI ----------
class ChatBody(BaseModel):
    message: str
    conversation_id: Optional[str] = None


@router.post("/ai/chat")
async def ai_chat(body: ChatBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    return await ai_agent.chat(user, body.message, body.conversation_id, cid)


class AISearchBody(BaseModel):
    text: str


@router.post("/ai/search")
async def ai_search(body: AISearchBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    parsed = await ai_agent.parse_search(user, body.text)
    await audit("AI_ACTION", actor_id=user["id"], correlation_id=cid, entity_type="ai_search",
                metadata={"text": body.text, "ok": parsed.get("ok")})
    if not parsed.get("ok"):
        return {"ok": False, "message": parsed.get("message", "Could not understand.")}
    p = parsed["params"]
    trips = await svc.search_trips(origin=p.get("origin"), destination=p.get("destination"),
                                   date=p.get("date"), seat_kind=p.get("seat_kind"), ac=p.get("ac"))
    for t in trips:
        t["journey_score"] = svc.compute_journey_score(t)
    return {"ok": True, "params": p, "count": len(trips), "results": trips}


@router.get("/ai/conversations/{conversation_id}")
async def ai_history(conversation_id: str, user: dict = Depends(get_current_user)):
    msgs = await db.ai_messages.find({"conversation_id": conversation_id}, {"_id": 0}).sort("created_at", 1).to_list(200)
    return {"messages": msgs}


# ---------- Support ----------
class SupportBody(BaseModel):
    category: str
    subject: str
    description: Optional[str] = None
    booking_id: Optional[str] = None
    priority: str = "medium"


@router.get("/support")
async def my_cases(user: dict = Depends(get_current_user)):
    cases = await db.support_cases.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return {"cases": cases}


@router.post("/support")
async def create_case(body: SupportBody, request: Request, user: dict = Depends(get_current_user)):
    cid = get_correlation_id(request)
    case = {"id": new_id(), "user_id": user["id"], "category": body.category, "subject": body.subject,
            "description": body.description, "booking_id": body.booking_id, "priority": body.priority,
            "state": "open", "events": [{"at": now_iso(), "event": "created"}],
            "correlation_id": cid, "created_at": now_iso(), "updated_at": now_iso()}
    await db.support_cases.insert_one(case)
    await audit("SUPPORT_ACTION", actor_id=user["id"], correlation_id=cid, entity_type="support_case",
                entity_id=case["id"], metadata={"category": body.category})
    case.pop("_id", None)
    return {"case": case}
