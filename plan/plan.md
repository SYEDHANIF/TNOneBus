# TN OneBus AI — Unified Intelligent Bus Mobility & Passenger Safety Platform

A single app for Tamil Nadu where a passenger can search every government and private bus in one place, get an AI recommendation, pick a seat, pay, receive one digital ticket, track the bus live, and travel safely with built-in women-safety tools.
Tagline: *One Search. One Ticket. One Safe Journey. One AI Assistant.*

---

## Important: this plan will not be built in the current environment

The specification requires **PostgreSQL** as the database. This hosted build-and-deploy platform only provides **MongoDB** as its managed, persistent database; a manually installed Postgres inside the container is not supported and would not reliably persist or deploy. You chose to **not build here** and to move the project to an environment that supports PostgreSQL.

Therefore this document is a **blueprint for approval**, not a build order for this platform. It captures the product decisions so the same plan can be executed where Postgres is available. The sections below describe the first version (MVP) you asked for.

---

## Who it's for

- **Passengers** (registered and guest) travelling within Tamil Nadu — including elderly, low-digital-literacy, and differently-abled users, and women prioritising safety.
- **Operator staff** of government (SETC, TNSTC, MTC) and participating private operators, managing trips, schedules, seats, boarding points, and service status.
- **Government / operations & safety control room staff**, monitoring statewide buses, bookings, revenue, delays, SOS, and safety incidents.
- **Support, finance, and admin users** handling cases, refunds, reconciliation, and platform configuration.

---

## Core features and experience (first version)

**Journey & booking (built fully first)**
- Unified search across government + private operators in one normalized result set, with sort (time/fare/score) and filters (operator type, AC/non-AC, sleeper/seater, accessibility, boarding point, time range).
- Trip details, interactive seat map (available / booked / held seats, berth and seat types, accessible seats, per-seat fare, accessible text alternative to the visual map).
- Passenger details with data-minimisation and consent capture.
- Seat hold with a visible countdown and automatic release on expiry; idempotent so retries never double-hold or double-charge.
- Checkout through a clearly labelled **payment sandbox simulator** (UPI / card / net-banking style flows) that can deterministically produce success, failure, pending, timeout, and duplicate outcomes.
- **Payment Rescue / recovery**: when payment and booking status disagree, deterministic rules decide recover-vs-refund; the AI only explains, never decides money.
- Booking confirmation with PNR, unified digital ticket (QR, boarding point, track link, shareable, offline-viewable), and **My Trips** (upcoming / completed / cancelled / refund-processing).
- Cancellation with policy + refund quote shown before confirming, and refund status tracking through its lifecycle.
- Notifications for the key booking and trip events.

**AI assistant (core built first)**
- "Ask OneBus AI" persistent assistant powered by **GPT-6 Luna**.
- Natural-language journey search in **English and Tamil**, with practical Tanglish where feasible, turning free text/voice into structured search parameters shown for confirmation.
- Contextual chatbot that answers using the signed-in user's real booking, payment, refund, tracking, and boarding data — and plainly says when it cannot verify something rather than guessing.
- Journey Reliability Score (explainable), AI journey recommendation (with reasons, never hiding alternatives), and Smart Seat Advisor.
- The AI never touches the database or money directly; it calls a governed set of approved tools, and critical actions (cancel, rebook, share precise location, safety escalation, passenger/financial changes) require explicit user confirmation. AI actions and tool calls are audited.

**Journey intelligence (core built first)**
- Simulated GPS + a lightweight map (no external maps key), live tracking with last-updated timestamp and clear GPS-stale / GPS-offline states.
- Predictive ETA (clearly marked estimated), Journey Mode near departure, and boarding-point navigation with geofence arrival alerts.

**Women safety (working slice built first, deepened later)**
- Safe Journey Mode (opt-in, consent-based), trusted contacts, and secure **time-limited, revocable** live trip-sharing links.
- SOS and Silent Alert that create real high-priority safety incidents with attached trip/location context.
- A Safety Operations Console where authorised staff acknowledge and manage incidents.
- Route-deviation and unexpected-stop detection that surface anomalies for review **without** auto-labelling them as dangerous.

**Operator & Government portals (read real data first)**
- Operator portal: dashboard, routes, schedules, vehicles, trips, boarding points, bookings, delays, service cancellation, GPS status.
- Government / Admin command center: active buses, booking/revenue/payment-success/refund KPIs, delays, cancellations, GPS-offline, support, AI usage, safety incidents, SOS, and route-deviation metrics — all reading live application state.

**Foundations throughout**
- Email/password authentication plus role-based access across the roles above; versioned APIs under `/api/v1` with input validation, correlation IDs, structured errors, idempotency on booking/payment, and audit logging.
- Mobile-first responsive UI in Tamil/English targeting WCAG 2.2 AA (keyboard, screen-reader labels, high contrast, large touch targets, reduced motion, low-bandwidth fallback).
- Explicit, specific states for every error condition in the spec (operator/inventory/seat unavailable, hold expired, payment/booking timeout, GPS stale/offline, AI unavailable, map unavailable, network offline, safety adapter unavailable) — never a bare "something went wrong".
- Realistic seed data: ≥15 operators (incl. SETC, TNSTC, MTC), ≥50 routes, ≥200 trips, the eight named demo corridors, multiple seat layouts, plus demo GPS, bookings, payments, refunds, support cases, and safety incidents. Private operators clearly labelled synthetic/demo.
- A **Demo Mode** running the four stakeholder scenarios (Tamil AI search → ticket → tracking; payment-failure → rescue; cancellation → AI alternatives/refund; safe journey → route deviation → ops review).

---

## User flow (primary passenger journey)

Home → enter or speak journey (EN/TA) → unified search → compare + AI recommendation + reliability score → trip details → seat map / Smart Seat Advisor → passenger details → seat hold (countdown) → checkout → payment sandbox → (payment recovery if statuses disagree) → booking confirmed + digital ticket → My Trips → Journey Mode → live tracking + predictive ETA → boarding navigation → Safe Journey / Share Trip / SOS / Ask AI during travel → arrival → sharing auto-expires. Disruption branch: delay/cancellation → alert → AI alternatives → rebook or refund.

---

## UI / UX feel

Professional, government-grade and trustworthy — calm, high-contrast, high-readability, minimal clutter, mobile-first with large touch targets and a persistent bottom nav (Home | Trips | Track | AI | Profile). Journey Mode foregrounds Safe Journey, Share Trip, SOS, and Ask AI. Status is never conveyed by colour alone; loading, empty, and error states are consistent everywhere. Tamil and English are first-class throughout.

---

## Implementation phases

**Phase 1 — MVP (the version described above).** A deep end-to-end vertical slice: Phases 1–2 of the spec in full (auth, masters, search, seat map, seat hold, payment sandbox, ticket, My Trips, notifications), the core of Phase 3 (AI search + contextual chatbot + journey score + smart seat), Phase 4 core (simulated GPS, live tracking, predictive ETA, Journey Mode, boarding navigation), a working Safe Journey / trip-sharing / SOS slice, and Operator + Government dashboards reading real data — plus seed data, Demo Mode, audit logging, and accessibility.

**Phase 2 — Recovery & safety depth.** Full payment reconciliation rules engine and all five payment/booking mismatch scenarios, cancellation-rule configurability, refund assistant and SLA escalation, disruption-recovery alternatives, and the full safety set (route-deviation/unexpected-stop tuning, silent alert, boarding safety intelligence, AI Safety Assistant, trusted-arrival notification, complete safety audit).

**Phase 3 — Hardening & operations.** Full analytics/demand forecasting, admin configurability (seat-hold timeout, score weights, refund SLA, thresholds, templates), OAuth/OIDC + MFA-ready privileged access, rate limiting, complete audit coverage, DR/BCP, WCAG 2.2 AA validation, performance tuning, and the automated unit/integration/E2E test suites named in the spec.

Only Phase 1 is in scope for the first build.

---

## Assumptions

- **No build on this platform.** Per your decision, nothing is implemented here; the project moves to a PostgreSQL-capable environment. This document is the blueprint to execute there.
- **Database:** PostgreSQL with UUID primary keys and the ~48 entities in the spec, each with created_at / updated_at / status / correlation_id / audit metadata and optimistic-locking versions where needed.
- **AI model:** GPT-6 Luna for all AI features, behind a governed tool/function layer and RAG for rules/FAQs; the model has no direct DB or payment access.
- **Payments:** a clearly-labelled sandbox simulator for UPI/cards/net-banking (no real gateway), chosen so payment-failure and recovery flows can be demonstrated deterministically. No CVV / UPI PIN / raw banking credentials are ever stored.
- **GPS & maps:** simulated GPS feed and a lightweight self-contained map; no Google Maps or external maps key.
- **External integrations** (operator inventory, notifications SMS/push/email, safety/control-room/emergency, maps) are implemented as clearly-labelled sandbox/mock adapters for the MVP, with real-integration seams left in place.
- **Channels:** responsive mobile-first web is the MVP target (covers the Android/iOS experience via the browser); native app builds are out of scope for the first version.
- **Private operators** are synthetic/demo records and labelled as such; only SETC, TNSTC, MTC represent the named government operators.
- **Secrets** come from environment configuration only (`.env.example` provided); none are hard-coded or committed.
- **Ambiguities** are resolved in favour of passenger simplicity, government trust, security, accessibility, transaction reliability, and feasibility, as the spec directs.
