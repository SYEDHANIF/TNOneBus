# TN OneBus AI — Next Build: Refund Assistant, Boarding Safety, Admin Controls, Richer Analytics

Four additions to the existing TN OneBus AI platform that make refunds self-explaining, boarding safer, the system tunable by admins, and the government view trend-aware.
Built on top of the live app; nothing already working is removed or changed in behaviour unless noted.

## Who it's for
- **Passengers** waiting on refunds or boarding a bus — especially women choosing safer gates and stops.
- **Admins / government operations** who need to tune platform rules and read trends, not just today's snapshot.
- **Support staff** who pick up refund cases that breach their promised time.

## Core features and experience

### 1. Refund Assistant
- A refund tracker for passengers showing each refund's stage (initiated → processing → completed) and the promised-by time.
- "Ask OneBus AI" can answer "where is my refund?" with the real stage and whether it is on time or overdue — and never guesses when it can't verify.
- When a refund passes its promised time, the system automatically raises a support case and escalates it to the support/admin queue, so a human picks it up without the passenger chasing.

### 2. Boarding Safety Intelligence
- Each boarding point carries safety attributes — well-lit, CCTV present, staffed, women-only gate, and an overall safety indication — shown on trip details, the digital ticket, and the live boarding screen.
- Passengers can prefer or filter for safer boarding points; women-only gates are clearly marked.
- Framed as guidance that helps passengers choose — never labelling any stop as "dangerous".
- Attributes are seeded per boarding point as clearly-marked demo data.

### 3. Admin Controls
- An admin settings screen to change platform rules that take effect immediately across the live app:
  - Seat-hold countdown length.
  - Journey Reliability Score weights.
  - Cancellation rules and refund percentages.
  - Refund promised-time (SLA) and the safety geofence / route-deviation thresholds.
- Changes are recorded in the audit trail; a reset-to-defaults option is included.

### 4. Richer Analytics
- The Government Command Center gains trend charts over time: revenue, bookings, payment success, on-time performance, and safety incidents.
- Charts are populated now from realistic demo history (clearly labelled), and continue updating as the app is used.

## User flow
- **Refund:** My Trips → Refunds shows stages and promised-by time → if overdue, a case is auto-raised and visible to support/admin → passenger can also just ask the AI for status.
- **Boarding safety:** Search → trip details show boarding-point safety → passenger prefers a safer/women-only gate → the chosen gate and its safety info appear on the ticket and live boarding screen.
- **Admin controls:** Admin → Settings → adjust a rule → saved and applied live (e.g. a new booking immediately uses the new seat-hold time) → change logged.
- **Analytics:** Admin → Command Center → trend charts alongside the existing KPI tiles.

## UI/UX feel
Consistent with the current app: professional, government-trust, mobile-first, bilingual Tamil/English, accessible (status never by colour alone, clear labels, large touch targets). Safety information is reassuring and advisory in tone. Admin settings and analytics live in the existing dark command-center style.

## Implementation phases
- **Phase 1 (built now):** All four features as described above — Refund Assistant (tracker + AI answers + auto-escalation of overdue refunds), Boarding Safety Intelligence (seeded attributes, display, prefer/filter, women-only gates), Admin Controls (live-applied settings for hold time, score weights, cancellation/refund rules, SLA + safety thresholds, with audit and reset), and Richer Analytics (trend charts from demo history).
- **Phase 2 (later):** Deeper refund workflows (partial refunds, reason-specific SLAs, a support SLA escalation ladder); admin-editable boarding-safety attributes and operator-submitted safety info; configurable alert templates; richer filters on analytics (by operator, corridor, date range).
- **Phase 3 (later):** Predictive analytics and demand/safety forecasting from the accumulated history; anomaly alerting thresholds surfaced in analytics; export/reporting for government review.

## Assumptions
- Analytics trend charts are populated now by **synthesized, realistic, demo-labelled historical time-series**, and also record real metrics going forward (per your choice).
- Boarding-point safety attributes are **seeded synthetic data per boarding point**, clearly marked as demo (per your choice).
- **Admin Controls apply to all four rule groups** — seat-hold timeout, score weights, cancellation/refund rules, and refund SLA + safety thresholds — and take effect live (default, since this question was skipped).
- **Refund Assistant both** surfaces status in the AI chat and passenger tracker **and** auto-creates/escalates a support case when a refund is overdue (default, since this question was skipped).
- These are additive; existing search, booking, payment, tracking, safety, and portal behaviour stay as-is. Private operators and all safety/boarding attributes remain clearly labelled synthetic/demo.
- Tamil/English and accessibility coverage extend to all new screens.
