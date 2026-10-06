"""Iteration 3 tests - Refund Assistant, Boarding Safety, Admin Settings, Analytics Trends."""
import os
import time
import uuid
import pytest
import requests

def _load_base_url():
    v = os.environ.get("REACT_APP_BACKEND_URL", "").strip()
    if v:
        return v.rstrip("/")
    try:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("REACT_APP_BACKEND_URL="):
                    return line.split("=", 1)[1].strip().rstrip("/")
    except Exception:
        pass
    return ""

BASE_URL = _load_base_url()
API = f"{BASE_URL}/api/v1"

CREDS = {
    "passenger": ("demo@onebus.tn.gov.in", "Demo@2026"),
    "admin": ("syedhanif@espotg.com", "OneBus@2026"),
    "operator": ("operator@onebus.tn.gov.in", "Operator@2026"),
}


def _login(email, password):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def tokens():
    return {k: _login(e, p) for k, (e, p) in CREDS.items()}


def _h(t):
    return {"Authorization": f"Bearer {t}"}


# ==================== REFUND ASSISTANT ====================
class TestRefundAssistant:
    def test_refunds_have_new_fields(self, tokens):
        r = requests.get(f"{API}/refunds", headers=_h(tokens["passenger"]))
        assert r.status_code == 200
        d = r.json()
        assert "overdue" in d and isinstance(d["overdue"], int)
        assert isinstance(d["refunds"], list)
        if not d["refunds"]:
            pytest.skip("no seeded refunds for passenger")
        for rf in d["refunds"]:
            for k in ("stage_index", "promised_by", "overdue", "on_time", "escalated"):
                assert k in rf, f"missing {k} in refund {rf.get('id')}"
            assert isinstance(rf["stage_index"], int)
            assert isinstance(rf["overdue"], bool)
            assert isinstance(rf["escalated"], bool)

    def test_overdue_refund_auto_escalates(self, tokens):
        # Background loop runs every ~30s. Wait up to 40s.
        deadline = time.time() + 45
        escalated_rf = None
        while time.time() < deadline:
            r = requests.get(f"{API}/refunds", headers=_h(tokens["passenger"]))
            refunds = r.json()["refunds"]
            escalated_rf = next((rf for rf in refunds if rf.get("escalated")), None)
            if escalated_rf and escalated_rf.get("support_case_id"):
                break
            time.sleep(5)
        assert escalated_rf, "no escalated refund found within 45s"
        assert escalated_rf.get("support_case_id"), "escalated refund missing support_case_id"

        # Verify support case exists
        rs = requests.get(f"{API}/support", headers=_h(tokens["passenger"]))
        assert rs.status_code == 200, rs.text
        cases = rs.json().get("cases") or rs.json().get("support_cases") or []
        auto = [c for c in cases if c.get("auto_raised") and c.get("state") == "escalated"
                and c.get("priority") == "high"]
        assert auto, f"no auto-raised escalated support case: {cases}"
        titles = " ".join((c.get("title") or c.get("subject") or "") for c in auto).lower()
        assert "refund" in titles or "overdue" in titles

    def test_ai_where_is_my_refund(self, tokens):
        r = requests.post(f"{API}/ai/chat",
                          json={"message": "Where is my refund?"},
                          headers=_h(tokens["passenger"]), timeout=60)
        assert r.status_code == 200, r.text
        reply = (r.json().get("reply") or r.json().get("message") or "").lower()
        assert reply, "empty AI reply"
        # expect it to mention something concrete: stage, overdue/on-time/escalated/initiated/processing/completed
        assert any(k in reply for k in ("refund", "stage", "overdue", "on time", "on-time",
                                        "escalat", "initiated", "processing", "completed")), f"vague: {reply}"


# ==================== BOARDING SAFETY ====================
@pytest.fixture(scope="module")
def sample_trip():
    r = requests.get(f"{API}/search", params={"origin": "Chennai", "destination": "Madurai"})
    results = r.json()["results"]
    for t in results:
        if t.get("available_seats", 0) >= 1:
            return t
    return results[0]


class TestBoardingSafety:
    def test_boarding_points_have_safety(self, sample_trip):
        r = requests.get(f"{API}/boarding-points/{sample_trip['id']}")
        assert r.status_code == 200
        bps = r.json()["boarding_points"]
        assert len(bps) > 0
        for bp in bps:
            s = bp.get("safety")
            assert s, f"no safety on bp {bp.get('id')}"
            assert s.get("safety_level") in ("high", "moderate", "basic")
            for k in ("well_lit", "cctv", "staffed", "women_only_gate"):
                assert k in s, f"missing {k}"
                assert isinstance(s[k], bool)

    def test_seat_hold_with_boarding_point_persists(self, tokens, sample_trip):
        # pick a bp
        bps = requests.get(f"{API}/boarding-points/{sample_trip['id']}").json()["boarding_points"]
        chosen = bps[-1]  # pick last (not default first)
        # available seats
        seats_resp = requests.get(f"{API}/seats/{sample_trip['id']}").json()["seats"]
        avail = [s["seat_no"] for s in seats_resp if s.get("status") == "available"][:1]
        assert avail, "no available seats"
        rh = requests.post(f"{API}/seat-holds",
                           json={"trip_id": sample_trip["id"], "seat_nos": avail,
                                 "passengers": [{"name": "B", "age": 30, "gender": "F"}],
                                 "boarding_point_id": chosen["id"]},
                           headers=_h(tokens["passenger"]))
        assert rh.status_code == 200, rh.text
        hold = rh.json()["hold"]
        rp = requests.post(f"{API}/payments",
                           json={"hold_id": hold["id"], "scenario": "success"},
                           headers=_h(tokens["passenger"]))
        assert rp.status_code == 200, rp.text
        booking = rp.json().get("booking") or {}
        booking_id = booking.get("id")
        assert booking_id
        # ticket shows chosen boarding
        rt = requests.get(f"{API}/tickets/{booking_id}", headers=_h(tokens["passenger"]))
        assert rt.status_code == 200
        tk = rt.json()["ticket"]
        bp_on_ticket = tk.get("boarding_point") or booking.get("boarding_point") or {}
        assert bp_on_ticket.get("id") == chosen["id"], f"wrong bp: {bp_on_ticket}"


# ==================== ADMIN SETTINGS ====================
class TestAdminSettings:
    def test_get_settings_admin(self, tokens):
        r = requests.get(f"{API}/admin/settings", headers=_h(tokens["admin"]))
        assert r.status_code == 200
        d = r.json()
        assert "settings" in d and "defaults" in d
        for k in ("seat_hold_seconds", "score_weights", "refund_sla_hours",
                  "geofence_meters", "unexpected_stop_minutes", "cancellation_rules"):
            assert k in d["settings"], f"missing {k}"

    def test_passenger_forbidden(self, tokens):
        r = requests.get(f"{API}/admin/settings", headers=_h(tokens["passenger"]))
        assert r.status_code == 403
        rp = requests.put(f"{API}/admin/settings",
                          json={"seat_hold_seconds": 300},
                          headers=_h(tokens["passenger"]))
        assert rp.status_code == 403
        rr = requests.post(f"{API}/admin/settings/reset", headers=_h(tokens["passenger"]))
        assert rr.status_code == 403

    def test_update_and_apply_live(self, tokens):
        # Change score weights to gps-heavy
        payload = {"score_weights": {"operator": 0.1, "punctuality": 0.1, "gps": 0.8},
                   "seat_hold_seconds": 420}
        r = requests.put(f"{API}/admin/settings", json=payload, headers=_h(tokens["admin"]))
        assert r.status_code == 200, r.text
        s = r.json()["settings"]
        assert s["score_weights"]["gps"] == 0.8
        assert s["seat_hold_seconds"] == 420

        # Verify seat_hold_seconds applied to new hold expiry
        res = requests.get(f"{API}/search",
                           params={"origin": "Chennai", "destination": "Madurai"}).json()["results"]
        trip = next((t for t in res if t.get("available_seats", 0) >= 1), res[0])
        avail = [x["seat_no"] for x in requests.get(f"{API}/seats/{trip['id']}").json()["seats"]
                 if x.get("status") == "available"][:1]
        if avail:
            rh = requests.post(f"{API}/seat-holds",
                               json={"trip_id": trip["id"], "seat_nos": avail},
                               headers=_h(tokens["passenger"]))
            if rh.status_code == 200:
                hold = rh.json()["hold"]
                from datetime import datetime
                exp = datetime.fromisoformat(hold["expires_at"].replace("Z", "+00:00"))
                created = datetime.fromisoformat(hold["created_at"].replace("Z", "+00:00")) if hold.get("created_at") else None
                if created:
                    delta = (exp - created).total_seconds()
                    assert 350 < delta < 500, f"hold ttl not applied: {delta}s"
                requests.delete(f"{API}/seat-holds/{hold['id']}", headers=_h(tokens["passenger"]))

    def test_reset_restores_defaults(self, tokens):
        r = requests.post(f"{API}/admin/settings/reset", headers=_h(tokens["admin"]))
        assert r.status_code == 200
        s = r.json()["settings"]
        assert s["seat_hold_seconds"] == 600
        assert s["refund_sla_hours"] == 72
        assert abs(s["score_weights"]["operator"] - 0.4) < 1e-6


# ==================== ANALYTICS TRENDS ====================
class TestAnalyticsTrends:
    def test_trends_series(self, tokens):
        r = requests.get(f"{API}/analytics/trends", headers=_h(tokens["admin"]))
        assert r.status_code == 200, r.text
        series = r.json()["series"]
        assert len(series) >= 14, f"expected >=14 points, got {len(series)}"
        for p in series:
            for k in ("date", "revenue", "bookings", "payment_success_rate",
                      "on_time_performance", "safety_incidents"):
                assert k in p, f"missing {k} in {p}"
        last = series[-1]
        assert last.get("is_demo") is False, f"last point should be live: {last}"

    def test_passenger_forbidden_trends(self, tokens):
        r = requests.get(f"{API}/analytics/trends", headers=_h(tokens["passenger"]))
        assert r.status_code == 403
