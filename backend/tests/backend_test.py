"""TN OneBus AI - Comprehensive Backend API Tests.

Covers: auth, search, trip/seat, seat-hold lifecycle, payments (success/fail/pending),
payment recovery + idempotency, bookings, tickets, cancellation+refund flow, tracking/ETA,
AI chat/search, Women Safety (trusted contacts, safe journey, trip sharing public access,
SOS, anomaly), Safety Console RBAC, Operator Portal, Government Command Center RBAC, audit.
"""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://onebus-passenger.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api/v1"

CREDS = {
    "passenger": ("demo@onebus.tn.gov.in", "Demo@2026"),
    "admin": ("syedhanif@espotg.com", "OneBus@2026"),
    "operator": ("operator@onebus.tn.gov.in", "Operator@2026"),
    "safety": ("safety@onebus.tn.gov.in", "Safety@2026"),
}


def _login(email, password):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=20)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    return r.json()


@pytest.fixture(scope="session")
def tokens():
    out = {}
    for k, (e, p) in CREDS.items():
        out[k] = _login(e, p)["token"]
    return out


def _h(tok): return {"Authorization": f"Bearer {tok}"}


# ========== AUTH ==========
class TestAuth:
    def test_login_passenger(self):
        d = _login(*CREDS["passenger"])
        assert d["user"]["email"] == CREDS["passenger"][0]
        assert "passenger" in d["user"]["roles"]
        assert d["token"]

    def test_login_invalid(self):
        r = requests.post(f"{API}/auth/login", json={"email": "demo@onebus.tn.gov.in", "password": "wrong"})
        assert r.status_code == 401
        assert r.json()["error"]["code"] == "INVALID_CREDENTIALS"

    def test_me_requires_token(self):
        r = requests.get(f"{API}/auth/me")
        assert r.status_code in (401, 403)

    def test_me_returns_user(self, tokens):
        r = requests.get(f"{API}/auth/me", headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        assert r.json()["user"]["email"] == CREDS["passenger"][0]

    def test_register_new_passenger(self):
        email = f"TEST_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(f"{API}/auth/register", json={
            "email": email, "password": "TestPass123", "name": "Test User"})
        assert r.status_code == 200
        d = r.json()
        assert d["user"]["email"] == email.lower()
        assert "passenger" in d["user"]["roles"]
        assert d["token"]


# ========== SEARCH ==========
class TestSearch:
    def test_search_basic(self, tokens):
        r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai"})
        assert r.status_code == 200
        d = r.json()
        assert d["count"] > 0
        assert "journey_score" in d["results"][0]

    def test_sort_by_fare(self):
        r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai", "sort": "fare"})
        results = r.json()["results"]
        fares = [t.get("base_fare", 0) for t in results]
        assert fares == sorted(fares), f"not sorted by fare: {fares[:5]}"

    def test_sort_by_score(self):
        r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai", "sort": "score"})
        results = r.json()["results"]
        assert len(results) > 0

    def test_filter_ac(self):
        r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai", "ac": "true"})
        for t in r.json()["results"]:
            assert t.get("is_ac") is True or t.get("ac") is True

    def test_filter_women_friendly(self):
        r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai", "women_friendly": "true"})
        assert r.status_code == 200


# ========== TRIP + SEATS ==========
@pytest.fixture(scope="session")
def sample_trip():
    r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai"})
    results = r.json()["results"]
    # pick one with GPS online
    for t in results:
        if t.get("available_seats", 0) >= 2:
            return t
    return results[0]


class TestTrip:
    def test_trip_details(self, sample_trip):
        r = requests.get(f"{API}/trips/{sample_trip['id']}")
        assert r.status_code == 200
        t = r.json()["trip"]
        assert "seats" in t
        assert len(t["seats"]) > 0
        assert all("status" in s for s in t["seats"])

    def test_seat_advice(self, sample_trip):
        r = requests.get(f"{API}/seats/{sample_trip['id']}/advice", params={"prefer": "window"})
        assert r.status_code == 200
        assert "advice" in r.json()


# ========== SEAT HOLD + PAYMENT ==========
def _find_available_seats(trip_id, n=1):
    r = requests.get(f"{API}/seats/{trip_id}")
    seats = r.json()["seats"]
    avail = [s["seat_no"] for s in seats if s.get("status") == "available"]
    return avail[:n]


@pytest.fixture
def fresh_hold(tokens, sample_trip):
    seats = _find_available_seats(sample_trip["id"], 1)
    assert seats, "no available seats"
    r = requests.post(f"{API}/seat-holds",
                      json={"trip_id": sample_trip["id"], "seat_nos": seats,
                            "passengers": [{"name": "T", "age": 30, "gender": "F"}]},
                      headers=_h(tokens["passenger"]))
    assert r.status_code == 200, r.text
    return r.json()["hold"], seats, sample_trip["id"]


class TestSeatHoldAndPayment:
    def test_create_hold_and_seat_flips(self, tokens, sample_trip):
        seats = _find_available_seats(sample_trip["id"], 1)
        r = requests.post(f"{API}/seat-holds",
                          json={"trip_id": sample_trip["id"], "seat_nos": seats},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        hold = r.json()["hold"]
        assert hold["expires_at"]
        # verify seat is now held
        r2 = requests.get(f"{API}/seats/{sample_trip['id']}")
        s = [x for x in r2.json()["seats"] if x["seat_no"] == seats[0]][0]
        assert s["status"] == "held"
        # cleanup
        requests.delete(f"{API}/seat-holds/{hold['id']}", headers=_h(tokens["passenger"]))

    def test_hold_already_held_fails(self, tokens, fresh_hold):
        hold, seats, trip_id = fresh_hold
        r = requests.post(f"{API}/seat-holds",
                          json={"trip_id": trip_id, "seat_nos": seats},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 409
        assert r.json()["error"]["code"] == "SEAT_UNAVAILABLE"

    def test_release_hold(self, tokens, fresh_hold):
        hold, seats, trip_id = fresh_hold
        r = requests.delete(f"{API}/seat-holds/{hold['id']}", headers=_h(tokens["passenger"]))
        assert r.status_code == 200

    def test_payment_success_creates_booking_and_ticket(self, tokens, fresh_hold):
        hold, seats, trip_id = fresh_hold
        idem = str(uuid.uuid4())
        r = requests.post(f"{API}/payments",
                          json={"hold_id": hold["id"], "scenario": "success", "idempotency_key": idem},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 200, r.text
        d = r.json()
        booking_id = (d.get("booking") or {}).get("id") or d.get("booking_id")
        assert booking_id, f"no booking: {d}"
        # ticket
        r2 = requests.get(f"{API}/tickets/{booking_id}", headers=_h(tokens["passenger"]))
        assert r2.status_code == 200
        tk = r2.json()
        assert tk["ticket"]["pnr"]
        # idempotency: replay same key
        r3 = requests.post(f"{API}/payments",
                           json={"hold_id": hold["id"], "scenario": "success", "idempotency_key": idem},
                           headers=_h(tokens["passenger"]))
        assert r3.status_code == 200
        d3 = r3.json()
        # should not create a new booking
        new_bid = (d3.get("booking") or {}).get("id") or d3.get("booking_id")
        assert new_bid == booking_id or d3.get("idempotent_replay") or d3.get("replay"), f"idempotency replay: {d3}"

    def test_payment_fail(self, tokens, fresh_hold):
        hold, seats, trip_id = fresh_hold
        r = requests.post(f"{API}/payments",
                          json={"hold_id": hold["id"], "scenario": "fail"},
                          headers=_h(tokens["passenger"]))
        # may return 200 with state=failed OR an error status
        d = r.json()
        assert not (d.get("booking") or d.get("booking_id")), f"booking created on fail: {d}"

    def test_payment_pending_then_recovery(self, tokens, sample_trip):
        seats = _find_available_seats(sample_trip["id"], 1)
        rh = requests.post(f"{API}/seat-holds",
                           json={"trip_id": sample_trip["id"], "seat_nos": seats},
                           headers=_h(tokens["passenger"]))
        hold = rh.json()["hold"]
        rp = requests.post(f"{API}/payments",
                           json={"hold_id": hold["id"], "scenario": "pending"},
                           headers=_h(tokens["passenger"]))
        assert rp.status_code == 200
        dp = rp.json()
        # Should not have booking yet
        assert not (dp.get("booking") or dp.get("booking_id")), f"pending created booking: {dp}"
        pay_id = (dp.get("payment") or {}).get("id") or dp.get("payment_id")
        assert pay_id, f"no payment id: {dp}"
        # recover
        rr = requests.post(f"{API}/payments/recover",
                           json={"payment_id": pay_id},
                           headers=_h(tokens["passenger"]))
        assert rr.status_code == 200, rr.text
        dr = rr.json()
        action = (dr.get("reconciliation") or {}).get("action") or dr.get("action")
        booking = dr.get("booking") or {}
        assert action == "recovered_booking" or booking.get("id"), f"recovery: {dr}"
        steps = (dr.get("reconciliation") or {}).get("steps") or dr.get("steps")
        assert steps, f"no steps: {dr}"


# ========== BOOKINGS + CANCELLATION ==========
@pytest.fixture(scope="session")
def confirmed_booking(tokens):
    """Create a confirmed booking we can cancel later."""
    r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai"})
    for t in r.json()["results"]:
        seats = _find_available_seats(t["id"], 1)
        if not seats:
            continue
        rh = requests.post(f"{API}/seat-holds",
                           json={"trip_id": t["id"], "seat_nos": seats,
                                 "passengers": [{"name": "C", "age": 25, "gender": "F"}]},
                           headers=_h(tokens["passenger"]))
        if rh.status_code != 200:
            continue
        hold = rh.json()["hold"]
        rp = requests.post(f"{API}/payments",
                           json={"hold_id": hold["id"], "scenario": "success"},
                           headers=_h(tokens["passenger"]))
        if rp.status_code == 200 and (rp.json().get("booking") or {}).get("id"):
            return rp.json()["booking"]["id"]
    pytest.skip("could not create a confirmed booking")


class TestBookingsAndCancellation:
    def test_list_my_bookings(self, tokens):
        r = requests.get(f"{API}/bookings", headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        assert isinstance(r.json()["bookings"], list)

    def test_cancel_quote(self, tokens, confirmed_booking):
        r = requests.get(f"{API}/cancellations/quote/{confirmed_booking}", headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        d = r.json()
        assert "refund_pct" in d and "refund_amount" in d

    def test_cancel_requires_confirm(self, tokens, confirmed_booking):
        r = requests.post(f"{API}/cancellations",
                          json={"booking_id": confirmed_booking, "confirm": False},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 400

    def test_cancel_and_refund_flow(self, tokens, confirmed_booking):
        r = requests.post(f"{API}/cancellations",
                          json={"booking_id": confirmed_booking, "confirm": True},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("refund_id") or d.get("refund"), f"no refund: {d}"
        # list refunds
        rl = requests.get(f"{API}/refunds", headers=_h(tokens["passenger"]))
        assert rl.status_code == 200
        refunds = rl.json()["refunds"]
        assert len(refunds) > 0
        rid = refunds[0]["id"]
        # advance refund
        ra = requests.post(f"{API}/refunds/{rid}/advance", headers=_h(tokens["passenger"]))
        assert ra.status_code == 200
        # advance twice more to completion
        requests.post(f"{API}/refunds/{rid}/advance", headers=_h(tokens["passenger"]))
        rfin = requests.post(f"{API}/refunds/{rid}/advance", headers=_h(tokens["passenger"]))
        assert rfin.json()["refund"]["state"] in ("processing", "completed")


# ========== TRACKING + ETA ==========
class TestTrackingETA:
    def test_tracking(self, sample_trip):
        r = requests.get(f"{API}/tracking/{sample_trip['id']}")
        assert r.status_code == 200
        d = r.json()
        assert "gps_status" in d

    def test_eta(self, sample_trip):
        r = requests.get(f"{API}/eta/{sample_trip['id']}")
        assert r.status_code == 200
        d = r.json()
        assert ("eta_minutes" in d) or (d.get("eta_available") is False)

    def test_eta_gps_offline(self):
        r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai"})
        trips = r.json()["results"]
        offline = [t for t in trips if t.get("gps_status") in ("offline", "stale")]
        if not offline:
            pytest.skip("no gps-offline trip available")
        re = requests.get(f"{API}/eta/{offline[0]['id']}")
        d = re.json()
        if d.get("eta_available") is False:
            assert d.get("reason") == "GPS_OFFLINE"

    def test_tick(self, tokens, sample_trip):
        r = requests.post(f"{API}/tracking/{sample_trip['id']}/tick", headers=_h(tokens["passenger"]))
        assert r.status_code == 200


# ========== AI ==========
class TestAI:
    def test_ai_chat_bus_location(self, tokens):
        r = requests.post(f"{API}/ai/chat",
                          json={"message": "Where is my bus?"},
                          headers=_h(tokens["passenger"]), timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("reply") or d.get("message"), f"no reply: {d}"

    def test_ai_search_tanglish(self, tokens):
        r = requests.post(f"{API}/ai/search",
                          json={"text": "Chennai to Madurai tomorrow AC sleeper"},
                          headers=_h(tokens["passenger"]), timeout=60)
        assert r.status_code == 200
        d = r.json()
        assert d.get("ok") is True
        assert "params" in d


# ========== WOMEN SAFETY ==========
class TestSafety:
    def test_trusted_contacts_crud(self, tokens):
        r = requests.post(f"{API}/trusted-contacts",
                          json={"name": "Mom", "phone": "+919999999999", "relation": "mother"},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        cid = r.json()["contact"]["id"]
        rl = requests.get(f"{API}/trusted-contacts", headers=_h(tokens["passenger"]))
        assert any(c["id"] == cid for c in rl.json()["contacts"])
        rd = requests.delete(f"{API}/trusted-contacts/{cid}", headers=_h(tokens["passenger"]))
        assert rd.status_code == 200

    def test_safe_journey_activate(self, tokens, sample_trip):
        r = requests.post(f"{API}/safety/safe-journey",
                          json={"booking_id": "demo", "trip_id": sample_trip["id"], "contact_ids": []},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        assert r.json()["safe_journey"]["state"] == "active"

    def test_trip_sharing_public_access_and_revoke(self, tokens, sample_trip):
        rc = requests.post(f"{API}/trip-sharing",
                           json={"trip_id": sample_trip["id"], "minutes": 60},
                           headers=_h(tokens["passenger"]))
        assert rc.status_code == 200
        tok = rc.json()["token"]
        # PUBLIC, no auth
        rv = requests.get(f"{API}/trip-sharing/{tok}")
        assert rv.status_code == 200
        assert rv.json()["trip"]["origin"]
        # revoke
        rr = requests.post(f"{API}/trip-sharing/{tok}/revoke", headers=_h(tokens["passenger"]))
        assert rr.status_code == 200
        rv2 = requests.get(f"{API}/trip-sharing/{tok}")
        assert rv2.status_code == 410
        assert rv2.json()["error"]["code"] == "SHARE_REVOKED"

    def test_sos_creates_incident(self, tokens, sample_trip):
        r = requests.post(f"{API}/safety/sos",
                          json={"trip_id": sample_trip["id"], "note": "test"},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        inc = r.json()["incident"]
        assert inc["severity"] == "high"
        assert inc["type"] == "sos"

    def test_anomaly_large_deviation_flags_review(self, tokens, sample_trip):
        r = requests.post(f"{API}/safety/anomaly",
                          json={"trip_id": sample_trip["id"], "kind": "route_deviation",
                                "deviation_meters": 10000},
                          headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        d = r.json()
        assert d["advisory_only"] is False
        assert d["incident"] is not None

    def test_anomaly_small_deviation_advisory_only(self, tokens, sample_trip):
        r = requests.post(f"{API}/safety/anomaly",
                          json={"trip_id": sample_trip["id"], "kind": "route_deviation",
                                "deviation_meters": 100},
                          headers=_h(tokens["passenger"]))
        d = r.json()
        assert d["advisory_only"] is True

    def test_passenger_cannot_list_incidents(self, tokens):
        r = requests.get(f"{API}/safety/incidents", headers=_h(tokens["passenger"]))
        assert r.status_code == 403

    def test_safety_officer_lists_and_actions(self, tokens):
        r = requests.get(f"{API}/safety/incidents", headers=_h(tokens["safety"]))
        assert r.status_code == 200
        items = r.json()["incidents"]
        if not items:
            pytest.skip("no incidents")
        incid = items[0]["id"]
        ra = requests.post(f"{API}/safety/incidents/{incid}/action",
                           json={"action": "acknowledge"}, headers=_h(tokens["safety"]))
        assert ra.status_code == 200
        assert ra.json()["incident"]["state"] == "acknowledged"
        rr = requests.post(f"{API}/safety/incidents/{incid}/action",
                           json={"action": "resolve"}, headers=_h(tokens["safety"]))
        assert rr.json()["incident"]["state"] == "resolved"


# ========== OPERATOR ==========
class TestOperator:
    def test_dashboard(self, tokens):
        r = requests.get(f"{API}/operator/dashboard", headers=_h(tokens["operator"]))
        assert r.status_code == 200
        d = r.json()
        for k in ("total_trips", "running", "delayed", "gps_offline", "total_bookings"):
            assert k in d

    def test_trips(self, tokens):
        r = requests.get(f"{API}/operator/trips", headers=_h(tokens["operator"]))
        assert r.status_code == 200
        assert isinstance(r.json()["trips"], list)

    def test_passenger_forbidden(self, tokens):
        r = requests.get(f"{API}/operator/dashboard", headers=_h(tokens["passenger"]))
        assert r.status_code == 403

    def test_delay_notifies(self, tokens, sample_trip):
        r = requests.post(f"{API}/operator/trips/delay",
                          json={"trip_id": sample_trip["id"], "delay_minutes": 15},
                          headers=_h(tokens["operator"]))
        assert r.status_code == 200
        assert "notified" in r.json()


# ========== ADMIN ==========
class TestAdmin:
    def test_command_center(self, tokens):
        r = requests.get(f"{API}/admin/command-center", headers=_h(tokens["admin"]))
        assert r.status_code == 200
        d = r.json()
        for k in ("active_buses", "revenue", "payment_success_rate", "on_time_performance",
                  "refund_backlog", "safety_incidents", "sos"):
            assert k in d, f"missing KPI {k}"

    def test_passenger_forbidden_cc(self, tokens):
        r = requests.get(f"{API}/admin/command-center", headers=_h(tokens["passenger"]))
        assert r.status_code == 403

    def test_operator_performance(self, tokens):
        r = requests.get(f"{API}/admin/operator-performance", headers=_h(tokens["admin"]))
        assert r.status_code == 200
        assert "operators" in r.json()

    def test_demand_forecast(self, tokens):
        r = requests.get(f"{API}/analytics/demand-forecast", headers=_h(tokens["admin"]))
        assert r.status_code == 200
        assert "top_corridors" in r.json()

    def test_audit(self, tokens):
        r = requests.get(f"{API}/audit", headers=_h(tokens["admin"]))
        assert r.status_code == 200
        assert isinstance(r.json()["events"], list)
