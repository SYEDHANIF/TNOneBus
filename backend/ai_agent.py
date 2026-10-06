"""TN OneBus AI - AI Orchestrator. LLM has NO direct DB/payment access; only governed read tools.
Write/financial/safety actions are returned as confirmation suggestions for the UI to execute via governed APIs."""
import os
import json
from typing import Optional

from core import db, new_id, now_iso, audit, logger
import services as svc

from emergentintegrations.llm.chat import LlmChat, UserMessage

AI_PROVIDER = os.environ.get("AI_MODEL_PROVIDER", "openai")
AI_MODEL = os.environ.get("AI_MODEL_NAME", "gpt-6-luna")
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")

SYSTEM_PROMPT = """You are "Ask OneBus AI", the assistant for TN OneBus AI, Tamil Nadu's unified government + private bus mobility and passenger-safety platform.
Rules:
- Reply in the user's language: English, Tamil (தமிழ்), or Tanglish. Match the language of the question.
- You can ONLY know booking, payment, refund, GPS, tracking, ETA, boarding, or trip facts by calling the provided tools. NEVER invent or guess these. If a tool returns nothing or data is unavailable, clearly say you cannot verify it.
- You must NOT modify any data yourself. For cancellation, rebooking, precise location sharing, SOS/safety escalation, passenger changes or any financial action, do NOT perform it: explain it and tell the user to confirm using the on-screen action. Set needs_confirmation when relevant.
- Be concise, warm, trustworthy and accessible. Use plain language.
- Reliability scores and anomaly info are advisory; never claim a route is dangerous without evidence.
"""

TOOLS = [
    {"type": "function", "function": {"name": "searchTrips", "description": "Search available bus trips between two cities.",
        "parameters": {"type": "object", "properties": {
            "origin": {"type": "string"}, "destination": {"type": "string"}, "date": {"type": "string", "description": "YYYY-MM-DD"},
            "seat_kind": {"type": "string", "enum": ["sleeper", "seater"]}, "ac": {"type": "boolean"}}, "required": ["origin", "destination"]}}},
    {"type": "function", "function": {"name": "getTripDetails", "description": "Get full details for a trip by id.",
        "parameters": {"type": "object", "properties": {"trip_id": {"type": "string"}}, "required": ["trip_id"]}}},
    {"type": "function", "function": {"name": "getSeatAvailability", "description": "Get available seats and smart seat advice for a trip.",
        "parameters": {"type": "object", "properties": {"trip_id": {"type": "string"}, "prefer": {"type": "string"}}, "required": ["trip_id"]}}},
    {"type": "function", "function": {"name": "getMyActiveBooking", "description": "Get the signed-in user's most relevant active/upcoming booking.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "getBooking", "description": "Get a booking by PNR for the current user.",
        "parameters": {"type": "object", "properties": {"pnr": {"type": "string"}}, "required": ["pnr"]}}},
    {"type": "function", "function": {"name": "getPaymentStatus", "description": "Get payment status for a booking of the current user.",
        "parameters": {"type": "object", "properties": {"booking_id": {"type": "string"}}, "required": ["booking_id"]}}},
    {"type": "function", "function": {"name": "getRefundStatus", "description": "Get latest refund status for the current user.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "getVehicleLocation", "description": "Get live GPS location & tracking for a trip.",
        "parameters": {"type": "object", "properties": {"trip_id": {"type": "string"}}, "required": ["trip_id"]}}},
    {"type": "function", "function": {"name": "getETA", "description": "Get predictive ETA for a trip.",
        "parameters": {"type": "object", "properties": {"trip_id": {"type": "string"}}, "required": ["trip_id"]}}},
    {"type": "function", "function": {"name": "getCancellationQuote", "description": "Get the refund quote for cancelling a booking.",
        "parameters": {"type": "object", "properties": {"booking_id": {"type": "string"}}, "required": ["booking_id"]}}},
    {"type": "function", "function": {"name": "findAlternativeTrips", "description": "Find alternative trips on the same route (disruption recovery).",
        "parameters": {"type": "object", "properties": {"trip_id": {"type": "string"}}, "required": ["trip_id"]}}},
    {"type": "function", "function": {"name": "suggestAction", "description": "Propose an action requiring explicit user confirmation (cancel, share_trip, sos, rebook).",
        "parameters": {"type": "object", "properties": {"action": {"type": "string", "enum": ["cancel", "share_trip", "sos", "rebook", "create_support_case"]},
            "booking_id": {"type": "string"}, "trip_id": {"type": "string"}, "reason": {"type": "string"}}, "required": ["action"]}}},
]


async def _dispatch(name: str, args: dict, user: dict) -> dict:
    uid = user["id"]
    try:
        if name == "searchTrips":
            trips = await svc.search_trips(origin=args.get("origin"), destination=args.get("destination"),
                                           date=args.get("date"), seat_kind=args.get("seat_kind"), ac=args.get("ac"), limit=5)
            return {"count": len(trips), "trips": [{"trip_id": t["id"], "operator": t["operator_name"], "type": t["operator_type"],
                    "departure": t["departure"], "arrival": t["arrival"], "fare_from": t["min_fare"],
                    "class": t["layout_label_en"], "available_seats": t["available_seats"],
                    "reliability_score": t["reliability_score"]} for t in trips]}
        if name == "getTripDetails":
            t = await svc.get_trip(args["trip_id"], with_seats=False)
            return {"trip_id": t["id"], "operator": t["operator_name"], "origin": t["origin"], "destination": t["destination"],
                    "departure": t["departure"], "arrival": t["arrival"], "class": t["layout_label_en"],
                    "available_seats": t["available_seats"], "score": svc.compute_journey_score(t)}
        if name == "getSeatAvailability":
            t = await svc.get_trip(args["trip_id"], with_seats=True)
            return {"available": t["available_seats"], "advice": svc.smart_seat_advice(t, prefer=args.get("prefer", "any"))}
        if name == "getMyActiveBooking":
            b = await db.bookings.find_one({"user_id": uid, "booking_state": {"$in": ["confirmed"]}}, {"_id": 0}, sort=[("departure", 1)])
            return b or {"message": "No active booking found. I cannot verify any trip."}
        if name == "getBooking":
            b = await db.bookings.find_one({"user_id": uid, "pnr": args["pnr"]}, {"_id": 0})
            return b or {"message": "No booking with that PNR for your account - I cannot verify it."}
        if name == "getPaymentStatus":
            b = await db.bookings.find_one({"id": args["booking_id"], "user_id": uid}, {"_id": 0})
            if not b:
                return {"message": "Booking not found - cannot verify payment."}
            p = await db.payment_transactions.find_one({"id": b.get("payment_id")}, {"_id": 0})
            return {"payment_state": (p or {}).get("state", "unknown"), "amount": (p or {}).get("amount")}
        if name == "getRefundStatus":
            r = await db.refund_transactions.find_one({"user_id": uid}, {"_id": 0}, sort=[("created_at", -1)])
            if not r:
                return {"message": "No refund on record - cannot verify."}
            r = svc.refund_with_status(r)
            return {"amount": r.get("amount"), "stage": r.get("state"), "promised_by": r.get("promised_by"),
                    "overdue": r.get("overdue"), "on_time": r.get("on_time"), "escalated": r.get("escalated"),
                    "note": "Escalated to support - a human is on it." if r.get("escalated") else
                            ("Past its promised time." if r.get("overdue") else "On track within promised time.")}
        if name == "getVehicleLocation":
            tr = await svc.get_tracking(args["trip_id"])
            if tr["gps_status"] == "offline":
                return {"gps_status": "offline", "message": "GPS offline - live location cannot be verified right now."}
            return tr
        if name == "getETA":
            return await svc.get_eta(args["trip_id"])
        if name == "getCancellationQuote":
            return await svc.cancellation_quote(args["booking_id"], uid)
        if name == "findAlternativeTrips":
            t = await svc.get_trip(args["trip_id"], with_seats=False)
            alts = await svc.search_trips(origin=t["origin"], destination=t["destination"], limit=5)
            return {"alternatives": [{"trip_id": a["id"], "operator": a["operator_name"], "departure": a["departure"],
                    "fare_from": a["min_fare"], "available_seats": a["available_seats"]} for a in alts if a["id"] != t["id"]]}
        if name == "suggestAction":
            return {"needs_confirmation": True, "action": args.get("action"), "booking_id": args.get("booking_id"),
                    "trip_id": args.get("trip_id"), "reason": args.get("reason"),
                    "message": "This action needs your explicit confirmation on screen."}
        return {"error": "unknown_tool"}
    except Exception as e:
        logger.warning(f"AI tool {name} failed: {e}")
        return {"error": "tool_failed", "detail": str(e)}


async def chat(user: dict, message: str, conversation_id: Optional[str], correlation_id: str) -> dict:
    conversation_id = conversation_id or new_id()
    # context block
    active = await db.bookings.find_one({"user_id": user["id"], "booking_state": "confirmed"}, {"_id": 0}, sort=[("departure", 1)])
    ctx = f"User: {user.get('name')} | language pref: {user.get('language','en')} | "
    ctx += f"active booking PNR: {active['pnr']} ({active['origin']}→{active['destination']}, trip {active['trip_id']})" if active else "no active booking"

    await db.ai_conversations.update_one({"id": conversation_id},
        {"$setOnInsert": {"id": conversation_id, "user_id": user["id"], "created_at": now_iso()}}, upsert=True)
    await db.ai_messages.insert_one({"id": new_id(), "conversation_id": conversation_id, "role": "user",
                                     "content": message, "created_at": now_iso()})

    if not EMERGENT_LLM_KEY:
        reply = "AI assistant is temporarily unavailable (no LLM key configured)."
        return {"conversation_id": conversation_id, "reply": reply, "tool_calls": [], "unavailable": True}

    try:
        chat_client = (LlmChat(api_key=EMERGENT_LLM_KEY, session_id=conversation_id,
                               system_message=SYSTEM_PROMPT + "\nCURRENT CONTEXT: " + ctx)
                       .with_model(AI_PROVIDER, AI_MODEL)
                       .with_tools(TOOLS, tool_choice="auto"))
        response = await chat_client.send_message_with_tools(UserMessage(text=message))
        tool_log = []
        guard = 0
        while getattr(response, "tool_calls", None) and guard < 5:
            guard += 1
            for tc in response.tool_calls:
                args = tc.arguments if isinstance(tc.arguments, dict) else json.loads(tc.arguments or "{}")
                result = await _dispatch(tc.name, args, user)
                tool_log.append({"name": tc.name, "args": args, "result_keys": list(result.keys())})
                await audit("AI_TOOL_CALL", actor_id=user["id"], correlation_id=correlation_id,
                            entity_type="ai_tool", entity_id=conversation_id, metadata={"tool": tc.name, "args": args})
                chat_client.add_tool_result(tc.id, json.dumps(result, default=str))
            response = await chat_client.send_message_with_tools()
        reply = response.content or "I'm not able to answer that right now."
    except Exception as e:
        logger.warning(f"AI chat failed: {e}")
        return {"conversation_id": conversation_id, "reply": "AI assistant is temporarily unavailable. Please try again shortly.",
                "tool_calls": [], "unavailable": True}

    await db.ai_messages.insert_one({"id": new_id(), "conversation_id": conversation_id, "role": "assistant",
                                     "content": reply, "tool_calls": tool_log, "created_at": now_iso()})
    await audit("AI_ACTION", actor_id=user["id"], correlation_id=correlation_id, entity_type="ai_conversation",
                entity_id=conversation_id, metadata={"tools_used": [t["name"] for t in tool_log]})
    return {"conversation_id": conversation_id, "reply": reply, "tool_calls": tool_log, "unavailable": False}


async def parse_search(user: dict, text: str) -> dict:
    """Turn free NL (EN/TA/Tanglish) into structured search params for confirmation."""
    if not EMERGENT_LLM_KEY:
        return {"ok": False, "message": "AI unavailable"}
    cities = ", ".join(list(svc.__dict__.get("CITIES", {}).keys())) if False else ""
    prompt = (f"Extract bus search parameters from this text (English/Tamil/Tanglish). "
              f"Return ONLY compact JSON with keys origin, destination, date (YYYY-MM-DD or null), "
              f"seat_kind (sleeper/seater/null), ac (true/false/null). Text: {text}")
    try:
        c = (LlmChat(api_key=EMERGENT_LLM_KEY, session_id="parse-" + new_id(),
                     system_message="You extract structured bus-search parameters. Output strict JSON only, no prose.")
             .with_model(AI_PROVIDER, AI_MODEL))
        resp = await c.send_message(UserMessage(text=prompt))
        raw = resp if isinstance(resp, str) else getattr(resp, "content", str(resp))
        raw = raw.strip().strip("`")
        if raw.startswith("json"):
            raw = raw[4:]
        data = json.loads(raw[raw.find("{"): raw.rfind("}") + 1])
        return {"ok": True, "params": data}
    except Exception as e:
        logger.warning(f"parse_search failed: {e}")
        return {"ok": False, "message": "Could not understand the request."}
