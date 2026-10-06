"""TN OneBus AI - Seed demo data. Reproducible, idempotent (wipes domain collections then reseeds)."""
import random
import math
from datetime import timedelta, datetime, timezone

from core import db, new_id, now_iso, hash_password, now_dt, gen_pnr, logger

random.seed(42)

CITIES = {
    "Chennai": (13.0827, 80.2707), "Madurai": (9.9252, 78.1198),
    "Coimbatore": (11.0168, 76.9558), "Tiruchirappalli": (10.7905, 78.7047),
    "Salem": (11.6643, 78.1460), "Tirunelveli": (8.7139, 77.7567),
    "Puducherry": (11.9416, 79.8083), "Bengaluru": (12.9716, 77.5946),
    "Erode": (11.3410, 77.7172), "Vellore": (12.9165, 79.1325),
    "Thanjavur": (10.7870, 79.1378), "Dindigul": (10.3624, 77.9695),
    "Karur": (10.9601, 78.0766), "Nagercoil": (8.1833, 77.4119),
    "Hosur": (12.7409, 77.8253), "Tiruppur": (11.1085, 77.3411),
    "Kumbakonam": (10.9602, 79.3845), "Villupuram": (11.9401, 79.4861),
    "Namakkal": (11.2189, 78.1674), "Kanyakumari": (8.0883, 77.5385),
}

# Government + private (synthetic/demo) operators
OPERATORS = [
    ("SETC", "State Express Transport Corporation", "government", False),
    ("TNSTC", "Tamil Nadu State Transport Corporation", "government", False),
    ("MTC", "Metropolitan Transport Corporation", "government", False),
    ("KPN", "KPN Travels", "private", True),
    ("Parveen", "Parveen Travels", "private", True),
    ("SRS", "SRS Travels", "private", True),
    ("YBM", "YBM Travels", "private", True),
    ("Rathimeena", "Rathimeena Travels", "private", True),
    ("Universal", "Universal Travels", "private", True),
    ("SRM", "SRM Transports", "private", True),
    ("Jabbar", "Jabbar Travels", "private", True),
    ("ARC", "ARC Travels", "private", True),
    ("Essaar", "Essaar Travels", "private", True),
    ("VKV", "VKV Travels", "private", True),
    ("National", "National Travels", "private", True),
    ("GreenLine", "GreenLine Electric", "private", True),
]

CORRIDORS = [
    ("Chennai", "Madurai"), ("Chennai", "Coimbatore"), ("Chennai", "Tiruchirappalli"),
    ("Chennai", "Salem"), ("Chennai", "Tirunelveli"), ("Madurai", "Coimbatore"),
    ("Coimbatore", "Bengaluru"), ("Chennai", "Puducherry"),
]

LAYOUTS = {
    "ac_sleeper": {"label_en": "AC Sleeper", "label_ta": "ஏசி ஸ்லீப்பர்", "ac": True, "kind": "sleeper", "fare_mult": 1.6},
    "ac_seater": {"label_en": "AC Seater (Volvo)", "label_ta": "ஏசி இருக்கை", "ac": True, "kind": "seater", "fare_mult": 1.3},
    "nonac_seater": {"label_en": "Non-AC Seater", "label_ta": "நான்-ஏசி இருக்கை", "ac": False, "kind": "seater", "fare_mult": 1.0},
    "nonac_sleeper": {"label_en": "Non-AC Sleeper", "label_ta": "நான்-ஏசி ஸ்லீப்பர்", "ac": False, "kind": "sleeper", "fare_mult": 1.25},
}

DEPARTURE_HOURS = [6, 8, 11, 14, 17, 20, 22, 23]


def haversine(a, b):
    lat1, lon1 = a
    lat2, lon2 = b
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    x = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    return round(2 * R * math.atan2(math.sqrt(x), math.sqrt(1 - x)), 1)


def interpolate(a, b, t):
    return (round(a[0] + (b[0] - a[0]) * t, 5), round(a[1] + (b[1] - a[1]) * t, 5))


def build_seats(layout_type: str, base_fare: float):
    cfg = LAYOUTS[layout_type]
    seats = []
    if cfg["kind"] == "sleeper":
        decks = ["lower", "upper"]
        cols = [0, 2, 3]  # single-left, double-right
        rows = range(5)
    else:
        decks = ["lower"]
        cols = [0, 1, 3, 4]
        rows = range(10)
    n = 0
    for deck in decks:
        prefix = "L" if deck == "lower" else "U"
        for r in rows:
            for c in cols:
                n += 1
                seat_no = f"{prefix}{n if deck=='lower' else n}"
                is_window = c in (0, 4) or (cfg["kind"] == "sleeper" and c == 0)
                delta = 20 if is_window else 0
                women_reserved = (deck == "lower" and r in (0, 1) and c in (cols[0], cols[-1]))
                accessible = (deck == "lower" and r == 0 and c == cols[0])
                seats.append({
                    "seat_no": seat_no,
                    "deck": deck,
                    "kind": cfg["kind"],
                    "row": r,
                    "col": c,
                    "position": "window" if is_window else "aisle",
                    "is_women_reserved": women_reserved,
                    "is_accessible": accessible,
                    "fare": round(base_fare + delta, 0),
                    "status": "available",  # available | booked | held
                    "hold_id": None,
                    "booking_id": None,
                })
    # renumber seat_no sequentially per deck for readability
    counters = {}
    for s in seats:
        p = "L" if s["deck"] == "lower" else "U"
        counters[p] = counters.get(p, 0) + 1
        s["seat_no"] = f"{p}{counters[p]}"
    return seats


async def seed_all(force: bool = False):
    existing = await db.trips.count_documents({})
    if existing > 0 and not force:
        logger.info(f"Seed skipped - {existing} trips present.")
        return {"skipped": True, "trips": existing}

    domain = ["operators", "vehicles", "routes", "boarding_points", "trips",
              "seat_holds", "bookings", "tickets", "payment_transactions",
              "refund_transactions", "cancellations", "gps_events", "trip_eta",
              "notifications", "support_cases", "trusted_contacts", "safe_journeys",
              "trip_share_tokens", "safety_incidents", "route_deviation_events",
              "unexpected_stop_events", "ai_conversations", "ai_messages",
              "journey_scores", "admin_settings"]
    for c in domain:
        await db.drop_collection(c)

    # ---- Operators ----
    operators = []
    for code, name, otype, synthetic in OPERATORS:
        op = {
            "id": new_id(), "code": code, "name": name, "operator_type": otype,
            "is_synthetic_demo": synthetic, "rating": round(random.uniform(3.6, 4.8), 1),
            "status": "active", "contact_phone": "1800-XXX-" + str(random.randint(1000, 9999)),
            "created_at": now_iso(), "updated_at": now_iso(),
        }
        operators.append(op)
    await db.operators.insert_many(operators)

    # ---- Routes ----
    city_names = list(CITIES.keys())
    pairs = set(CORRIDORS)
    while len(pairs) < 50:
        a, b = random.sample(city_names, 2)
        pairs.add((a, b))
    pairs = list(pairs)

    routes = []
    boarding_points = []
    for (o, d) in pairs:
        dist = haversine(CITIES[o], CITIES[d])
        rid = new_id()
        # boarding points at origin (with clearly-marked demo safety attributes)
        bps = []
        for i, nm in enumerate([f"{o} Mofussil Bus Stand", f"{o} CMBT", f"{o} Koyambedu", f"{o} City Center"][: random.randint(2, 4)]):
            well_lit = random.random() > 0.3
            cctv = random.random() > 0.25
            staffed = random.random() > 0.35
            women_only_gate = random.random() > 0.6
            pts = sum([well_lit, cctv, staffed, women_only_gate])
            safety_level = "high" if pts >= 3 else ("moderate" if pts == 2 else "basic")
            safety = {"well_lit": well_lit, "cctv": cctv, "staffed": staffed,
                      "women_only_gate": women_only_gate, "safety_level": safety_level, "is_demo": True}
            bp = {"id": new_id(), "route_id": rid, "city": o, "name": nm,
                  "lat": round(CITIES[o][0] + random.uniform(-0.02, 0.02), 5),
                  "lon": round(CITIES[o][1] + random.uniform(-0.02, 0.02), 5),
                  "sequence": i, "kind": "boarding", "status": "active",
                  "safety": safety, "created_at": now_iso()}
            boarding_points.append(bp)
            bps.append({"id": bp["id"], "name": nm, "lat": bp["lat"], "lon": bp["lon"], "safety": safety})
        routes.append({
            "id": rid, "origin": o, "destination": d,
            "origin_coord": list(CITIES[o]), "dest_coord": list(CITIES[d]),
            "distance_km": dist, "is_corridor": (o, d) in CORRIDORS,
            "boarding_points": bps, "status": "active",
            "created_at": now_iso(), "updated_at": now_iso(),
        })
    await db.routes.insert_many(routes)
    await db.boarding_points.insert_many(boarding_points)

    # ---- Vehicles ----
    vehicles = []
    for op in operators:
        for i in range(4):
            vehicles.append({
                "id": new_id(), "operator_id": op["id"], "operator_code": op["code"],
                "registration_no": f"TN-{random.randint(1,99):02d}-{random.choice('ABCDEFGH')}{random.choice('XYZPQ')}-{random.randint(1000,9999)}",
                "layout_type": random.choice(list(LAYOUTS.keys())),
                "gps_device_id": "GPS-" + new_id()[:8], "gps_status": "online",
                "status": "active", "created_at": now_iso(), "updated_at": now_iso(),
            })
    await db.vehicles.insert_many(vehicles)

    # ---- Trips ----
    trips = []
    gps_events = []
    base_date = now_dt().replace(hour=0, minute=0, second=0, microsecond=0)
    trip_target = 220
    attempts = 0
    while len(trips) < trip_target and attempts < 5000:
        attempts += 1
        route = random.choice(routes)
        op = random.choice(operators)
        veh = random.choice([v for v in vehicles if v["operator_id"] == op["id"]])
        layout_type = veh["layout_type"]
        day_offset = random.randint(0, 6)
        hour = random.choice(DEPARTURE_HOURS)
        dep = base_date + timedelta(days=day_offset, hours=hour, minutes=random.choice([0, 15, 30]))
        avg_speed = 48 if not LAYOUTS[layout_type]["ac"] else 55
        duration_h = route["distance_km"] / avg_speed
        arr = dep + timedelta(hours=duration_h)
        base_fare = round(route["distance_km"] * random.uniform(1.1, 1.8) * LAYOUTS[layout_type]["fare_mult"], 0)
        seats = build_seats(layout_type, base_fare)
        # randomly pre-book some seats for realism
        for s in random.sample(seats, k=random.randint(0, len(seats) // 3)):
            s["status"] = "booked"
        avail = sum(1 for s in seats if s["status"] == "available")
        reliability = round(random.uniform(62, 97), 0)
        tid = new_id()
        # progress: trips departing in past few hours are "running"
        now = now_dt()
        if dep <= now <= arr:
            trip_status = "running"
            t = (now - dep).total_seconds() / (arr - dep).total_seconds()
        elif now > arr:
            trip_status = "completed"
            t = 1.0
        else:
            trip_status = "scheduled"
            t = 0.0
        pos = interpolate(route["origin_coord"], route["dest_coord"], t)
        trips.append({
            "id": tid, "route_id": route["id"], "operator_id": op["id"],
            "operator_code": op["code"], "operator_name": op["name"],
            "operator_type": op["operator_type"], "is_synthetic_demo": op["is_synthetic_demo"],
            "vehicle_id": veh["id"], "registration_no": veh["registration_no"],
            "origin": route["origin"], "destination": route["destination"],
            "origin_coord": route["origin_coord"], "dest_coord": route["dest_coord"],
            "distance_km": route["distance_km"],
            "layout_type": layout_type, "layout_label_en": LAYOUTS[layout_type]["label_en"],
            "layout_label_ta": LAYOUTS[layout_type]["label_ta"],
            "is_ac": LAYOUTS[layout_type]["ac"], "seat_kind": LAYOUTS[layout_type]["kind"],
            "departure": dep.isoformat(), "arrival": arr.isoformat(),
            "duration_minutes": int(duration_h * 60),
            "base_fare": base_fare, "min_fare": min(s["fare"] for s in seats),
            "total_seats": len(seats), "available_seats": avail,
            "seats": seats, "boarding_points": route["boarding_points"],
            "reliability_score": reliability,
            "amenities": random.sample(["wifi", "charging", "water", "blanket", "cctv", "emergency_contact", "women_conductor"], k=random.randint(2, 5)),
            "women_friendly": random.random() > 0.4,
            "trip_status": trip_status, "delay_minutes": random.choice([0, 0, 0, 10, 25, 45]),
            "gps_status": random.choice(["online", "online", "online", "stale", "offline"]) if trip_status == "running" else "online",
            "current_position": list(pos), "progress": round(t, 3),
            "version": 1, "status": "active", "correlation_id": None,
            "created_at": now_iso(), "updated_at": now_iso(),
        })
        if trip_status == "running":
            gps_events.append({
                "id": new_id(), "trip_id": tid, "vehicle_id": veh["id"],
                "lat": pos[0], "lon": pos[1], "speed_kmph": random.randint(30, 80),
                "heading": random.randint(0, 359), "recorded_at": now_iso(),
                "gps_status": "online", "created_at": now_iso(),
            })
    await db.trips.insert_many(trips)
    if gps_events:
        await db.gps_events.insert_many(gps_events)

    # ---- Demo passenger & seeded bookings/payments/refunds/support/safety ----
    demo_pwd = hash_password("Demo@2026")
    demo_user = {
        "id": new_id(), "email": "demo@onebus.tn.gov.in", "password_hash": demo_pwd,
        "name": "Priya Demo", "phone": "+91 90000 00001", "roles": ["passenger"],
        "language": "en", "status": "active", "mfa_enabled": False,
        "created_at": now_iso(), "updated_at": now_iso(),
    }
    await db.users.update_one({"email": demo_user["email"]}, {"$set": demo_user}, upsert=True)

    # seed a couple of bookings for demo user from completed/scheduled trips
    sample_trips = random.sample(trips, 4)
    for i, tr in enumerate(sample_trips):
        seat = next((s for s in tr["seats"] if s["status"] == "available"), tr["seats"][0])
        bid = new_id()
        pnr = gen_pnr()
        fare = seat["fare"]
        pay = {
            "id": new_id(), "booking_id": bid, "user_id": demo_user["id"],
            "amount": fare, "method": "upi", "gateway_ref": "SANDBOX-" + new_id()[:10],
            "state": "success", "idempotency_key": new_id(),
            "correlation_id": None, "created_at": now_iso(), "updated_at": now_iso(),
        }
        await db.payment_transactions.insert_one(pay)
        booking = {
            "id": bid, "pnr": pnr, "user_id": demo_user["id"], "trip_id": tr["id"],
            "operator_name": tr["operator_name"], "origin": tr["origin"], "destination": tr["destination"],
            "departure": tr["departure"], "arrival": tr["arrival"],
            "seats": [seat["seat_no"]], "seat_kind": tr["seat_kind"], "layout_label_en": tr["layout_label_en"],
            "passengers": [{"name": "Priya Demo", "age": 29, "gender": "female", "seat_no": seat["seat_no"]}],
            "boarding_point": tr["boarding_points"][0] if tr["boarding_points"] else None,
            "amount": fare, "payment_id": pay["id"], "payment_state": "success",
            "booking_state": "confirmed" if tr["trip_status"] != "completed" else "completed",
            "status": "active", "version": 1, "correlation_id": None,
            "created_at": now_iso(), "updated_at": now_iso(),
        }
        await db.bookings.insert_one(booking)
        await db.tickets.insert_one({
            "id": new_id(), "booking_id": bid, "pnr": pnr, "user_id": demo_user["id"],
            "qr_payload": f"ONEBUS|{pnr}|{tr['id']}", "status": "valid", "created_at": now_iso(),
        })

    # support cases
    for _ in range(6):
        await db.support_cases.insert_one({
            "id": new_id(), "user_id": demo_user["id"], "category": random.choice(["refund", "booking", "tracking", "lost_item", "general"]),
            "subject": random.choice(["Refund not received", "Bus delayed", "Left bag on bus", "Seat issue"]),
            "priority": random.choice(["low", "medium", "high"]), "state": random.choice(["open", "in_progress", "resolved"]),
            "created_at": now_iso(), "updated_at": now_iso(), "events": [],
        })

    # safety incidents (historical, low rate, tied to specific routes for forecasting) + refunds
    incident_trips = random.sample(trips, min(60, len(trips)))
    for idx, tr in enumerate(incident_trips):
        days_ago = random.choices([0, 1, 2, 4, 7, 12, 20], weights=[5, 5, 4, 3, 3, 2, 2])[0]
        created = now_dt() - timedelta(days=days_ago, hours=random.randint(0, 23))
        await db.safety_incidents.insert_one({
            "id": new_id(), "user_id": demo_user["id"], "user_name": "Priya Demo",
            "type": random.choice(["sos", "silent_alert", "route_deviation", "unexpected_stop"]),
            "severity": random.choice(["high", "medium", "medium", "info"]),
            "state": random.choice(["acknowledged", "resolved", "resolved", "open"]),
            "trip_id": tr["id"], "location": None, "note": "Seeded demo incident",
            "created_at": created.isoformat(), "updated_at": now_iso(), "events": [],
        })
    for _ in range(25):
        tr = random.choice(trips)
        kind = random.choice(["route_deviation", "unexpected_stop"])
        coll = db.route_deviation_events if kind == "route_deviation" else db.unexpected_stop_events
        await coll.insert_one({"id": new_id(), "user_id": demo_user["id"], "trip_id": tr["id"], "kind": kind,
                               "severity": random.choice(["info", "review"]), "advisory": True, "state": "logged",
                               "created_at": (now_dt() - timedelta(days=random.randint(0, 20))).isoformat()})
    for _ in range(4):
        created = now_dt() - timedelta(hours=random.randint(2, 120))
        sla = 72
        state = random.choice(["initiated", "processing", "completed"])
        promised = created + timedelta(hours=sla)
        overdue = state != "completed" and promised < now_dt()
        await db.refund_transactions.insert_one({
            "id": new_id(), "booking_id": new_id(), "user_id": demo_user["id"],
            "amount": round(random.uniform(200, 900), 0), "state": state,
            "reason": "cancellation", "sla_hours": sla, "promised_by": promised.isoformat(),
            "escalated": False, "support_case_id": None,
            "created_at": created.isoformat(), "updated_at": now_iso(),
        })
    # one deliberately-overdue refund to showcase the Refund Assistant auto-escalation
    od_created = now_dt() - timedelta(hours=120)
    await db.refund_transactions.insert_one({
        "id": new_id(), "booking_id": new_id(), "user_id": demo_user["id"],
        "amount": 780, "state": "processing", "reason": "payment_success_booking_failed",
        "sla_hours": 72, "promised_by": (od_created + timedelta(hours=72)).isoformat(),
        "escalated": False, "support_case_id": None,
        "created_at": od_created.isoformat(), "updated_at": now_iso(),
    })

    # ---- Analytics history (synthesized, clearly demo-labelled time-series) ----
    daily = []
    for d in range(29, -1, -1):
        day = (now_dt() - timedelta(days=d)).date().isoformat()
        base_bookings = random.randint(180, 420) + (30 - d) * 4
        pay_success = round(random.uniform(88, 98), 1)
        otp = round(random.uniform(72, 95), 1)
        daily.append({
            "id": new_id(), "date": day, "is_demo": True,
            "revenue": round(base_bookings * random.uniform(380, 620)),
            "bookings": base_bookings,
            "payment_success_rate": pay_success,
            "on_time_performance": otp,
            "safety_incidents": random.randint(0, 4),
        })
    await db.analytics_daily.insert_many(daily)

    # admin settings
    await db.admin_settings.update_one({"id": "global"}, {"$set": {
        "id": "global", "seat_hold_seconds": 600, "cancellation_rules": [
            {"hours_before": 24, "refund_pct": 90}, {"hours_before": 6, "refund_pct": 50}, {"hours_before": 0, "refund_pct": 25},
        ], "score_weights": {"operator": 0.4, "punctuality": 0.35, "gps": 0.25},
        "refund_sla_hours": 72, "geofence_meters": 300, "route_deviation_multiplier": 3,
        "unexpected_stop_minutes": 15, "updated_at": now_iso(),
    }}, upsert=True)

    logger.info(f"Seed complete: {len(operators)} operators, {len(routes)} routes, {len(trips)} trips.")
    return {"operators": len(operators), "routes": len(routes), "trips": len(trips), "vehicles": len(vehicles)}
