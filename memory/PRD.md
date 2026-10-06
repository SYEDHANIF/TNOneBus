# TN OneBus AI — Product Requirements & Build Record

## Original Problem Statement
Build **TN OneBus AI – Unified Intelligent Bus Mobility and Passenger Safety Platform** for Tamil Nadu per the uploaded v1.1 Functional Specification. Tagline: *One Search. One Ticket. One Safe Journey. One AI Assistant.* Unified passenger journey across government (SETC/TNSTC/MTC) and private operators: Search → Compare → AI Recommend → Seat → Passenger Details → Seat Hold → Pay → Payment Recovery → Ticket → Track → ETA → Boarding Nav → Safe Journey → AI Support → Cancellation/Refund/Disruption Recovery.

## Architecture (as built)
- **Frontend:** React 19 (CRA/craco), Tailwind + shadcn/ui, react-router, TanStack Query, mobile-first, bilingual EN/தமிழ், WCAG-minded (aria labels, text seat alternative, status not by colour alone).
- **Backend:** FastAPI, modular routers under `/api/v1` (auth, users, search, operators, routes, trips, seats, seat-holds, payments, refunds, cancellations, bookings, tickets, boarding-points, notifications, tracking, eta, ai, support, safety, trusted-contacts, trip-sharing, operator, admin, analytics, audit, demo). JWT Bearer auth + RBAC, correlation IDs, structured errors, idempotency on payments, audit logging, background seat-hold expiry loop.
- **Database:** **MongoDB** (Motor). *Spec requested PostgreSQL; PostgreSQL is not available on this platform, so MongoDB was substituted — the spec explicitly permits a documented substitution when a requirement cannot run in the environment. Entity model mirrors the spec's ~48 tables as collections with id/created_at/updated_at/status/correlation_id/version.*
- **AI:** GPT-6 Luna via Emergent LLM key (emergentintegrations). Governed tool layer — LLM has NO direct DB/payment access; read-only tools + confirmation-required suggestions.
- **External adapters (sandbox/mock, clearly labelled):** payment gateway simulator, simulated GPS, notifications (DB only), self-contained SVG map.

## User Roles
passenger, operator, admin (Government Command Center), safety_officer, support.

## Core Requirements (static)
Unified search+normalization, AI journey search (EN/TA/Tanglish), journey reliability score, smart seat advisor, interactive accessible seat map, seat hold w/ countdown + auto-expire, payment sandbox (success/fail/pending/timeout/duplicate), deterministic Payment Rescue, booking + digital ticket (QR/PNR), My Trips, cancellation + refund lifecycle, live tracking + predictive ETA + Journey Mode + boarding nav, women safety (Safe Journey, trusted contacts, time-limited revocable trip sharing, SOS, silent alert, advisory route-deviation/unexpected-stop, Safety Ops Console), Operator Portal, Government Command Center, Demo Mode, audit, i18n, error states.

## Implemented (2026-06 build, iteration 1–2)
- ✅ Phase 1 Foundation: auth+RBAC, operator/route/boarding-point/trip/seat-layout masters, seed data (16 operators incl SETC/TNSTC/MTC, 50 routes incl 8 named corridors, 220 trips, multiple seat layouts, demo bookings/payments/refunds/support/safety), search API+UI+normalization, filters+sort.
- ✅ Phase 2 Booking: trip details, smart seat map, passenger details, seat hold + expiry, checkout, payment sandbox + transaction states, idempotency, booking creation, digital ticket, My Trips, notifications. Real backend state changes verified.
- ✅ Phase 3 AI (core): conversational search, EN/TA/Tanglish, AI journey recommendation, reliability score, smart seat advisor, chatbot with context, governed tool layer, AI audit logging, guardrails (no DB writes, "cannot verify" honesty).
- ✅ Phase 4 Journey Intelligence (core): GPS simulation, live tracking, predictive ETA, Journey Mode, boarding navigation, GPS stale/offline states.
- ✅ Phase 5 Recovery (core): Payment Rescue reconciliation (success/pending/unknown scenarios), cancellation rules + quote, refund lifecycle, disruption alternatives via AI tool, support cases.
- ✅ Phase 6 Women Safety (working slice): Safe Journey, trusted contacts, secure time-limited revocable trip sharing, SOS, silent alert, advisory route-deviation/unexpected-stop, Safety Ops Console.
- ✅ Phase 7 Portals: Operator Portal (dashboard, trips, delay, cancel service, GPS status), Government Command Center (full KPI set + operator performance + demand forecast), audit view.
- ✅ Testing: backend 45/45 automated pass; frontend happy-paths verified (iteration_2 100%).
- ✅ Validation: backend + frontend end-to-end verified by testing agent (iterations 1 & 2).

## Implemented — iteration 3 (2026-06): Refund Assistant · Boarding Safety · Admin Controls · Richer Analytics
- ✅ **Refund Assistant:** refunds carry SLA `promised_by`; tracker shows stages + overdue/escalated badges; AI `getRefundStatus` returns real stage/on-time; background loop auto-raises + escalates a high-priority support case on SLA breach (verified).
- ✅ **Boarding Safety Intelligence:** per-boarding-point demo safety attributes (well_lit/cctv/staffed/women_only_gate/safety_level) shown on trip details, ticket, live boarding; passenger picks a boarding point (`boarding_point_id` on hold → booking). Advisory tone, never "dangerous".
- ✅ **Admin Controls:** `/admin/settings` for seat-hold seconds, journey-score weights, cancellation rules, refund SLA, geofence + unexpected-stop thresholds — applied live (weight change shifts score; hold change affects next hold), audited, with reset-to-defaults. RBAC admin-only.
- ✅ **Richer Analytics:** Command Center trend charts (revenue, bookings, payment success, on-time, safety incidents) from 14-day synthesized demo history + live latest point (recharts).
- ✅ Tested: backend 11/11 new tests pass; frontend 100% (fixed a missing `MapPin` import in TripDetails).

## Prioritized Backlog (remaining depth — spec Phases 5–8)
- **P1:** Full five payment/booking-mismatch matrix UI (duplicate/client-timeout edge flows), refund SLA escalation + refund assistant chat, cancellation-rule admin configurability UI.
- **P1:** Boarding Safety Intelligence, AI Safety Assistant deep flows, trusted-arrival push, geofence tuning UI.
- **P2:** Full analytics dashboards/charts, admin settings UI (hold timeout, score weights, thresholds, templates), OAuth/OIDC + MFA for privileged access, rate limiting, RAG knowledge base for rules/FAQs.
- **P2:** DR/BCP, performance tuning, formal WCAG 2.2 AA audit, expanded automated unit/integration/E2E suites, DB migration tooling.

## Notes / Limitations
- PostgreSQL → MongoDB substitution (platform constraint), documented above and in README.
- Payments, GPS, notifications, maps, and emergency/control-room integrations are sandbox/mock adapters with real-integration seams; private operators are synthetic/demo and labelled as such.
