# TN OneBus AI

**Unified Intelligent Bus Mobility & Passenger Safety Platform — Tamil Nadu**
*One Search. One Ticket. One Safe Journey. One AI Assistant.*

A single app to search every government and private bus in Tamil Nadu, get an AI recommendation, pick a seat, pay, receive one digital ticket, track the bus live, and travel safely with built-in women-safety tools — in English and தமிழ்.

---

## Stack
- **Frontend:** React 19, Tailwind CSS, shadcn/ui, react-router, TanStack Query (mobile-first, bilingual, accessible)
- **Backend:** FastAPI, modular routers under `/api/v1`, JWT auth + RBAC
- **Database:** MongoDB (Motor)
- **AI:** GPT-6 Luna via Emergent LLM key (governed tool layer)

> **Database note:** The functional spec requests PostgreSQL. This hosting platform provides managed **MongoDB** only, so MongoDB is used as a technically-necessary, documented substitution (the spec explicitly allows this when a requirement can't run in the environment). The domain model mirrors the spec's entities as collections; real-integration seams are preserved.

---

## Running (managed by supervisor)
- Backend: `sudo supervisorctl restart backend` (runs on :8001, routes prefixed `/api`)
- Frontend: `sudo supervisorctl restart frontend` (runs on :3000)
- Frontend talks to backend via `REACT_APP_BACKEND_URL` (see `frontend/.env`).

## Environment (`backend/.env`)
`MONGO_URL`, `DB_NAME`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `EMERGENT_LLM_KEY`, `AI_MODEL_PROVIDER`, `AI_MODEL_NAME`. No secrets are hard-coded in source.

## Seed data
On first boot the backend seeds: 16 operators (incl. **SETC, TNSTC, MTC** + synthetic/demo private operators), 50 routes (incl. the 8 named corridors), 220 trips across the next 7 days, multiple seat layouts (AC/Non-AC Sleeper & Seater), plus demo GPS, bookings, payments, refunds, support cases and safety incidents. Admin can re-seed from **Demo Mode → Reseed** or `POST /api/v1/demo/reseed`.

## Accounts
| Role | Email | Password |
|------|-------|----------|
| Admin (Govt Command Center) | syedhanif@espotg.com | OneBus@2026 |
| Operator | operator@onebus.tn.gov.in | Operator@2026 |
| Safety Officer | safety@onebus.tn.gov.in | Safety@2026 |
| Support | support@onebus.tn.gov.in | Support@2026 |
| Passenger (demo data) | demo@onebus.tn.gov.in | Demo@2026 |

Passengers can self-register in-app.

---

## Demo scenarios (Demo Mode in-app)
1. **Tamil AI Search → Ticket → Live Tracking** — AI search (தமிழ்/Tanglish) → unified results + Journey Score → Smart Seat → UPI sandbox → ticket → live tracking + predictive ETA → boarding nav.
2. **Payment Success → Booking Pending → Payment Rescue** — pay with the *pending* outcome, then run the deterministic Payment Rescue to recover the booking (or auto-refund).
3. **Bus Cancellation → AI Alternatives → Rebook/Refund** — operator cancels a service → passengers notified → AI finds alternatives → refund.
4. **Safe Journey → Route Deviation → AI Safety Alert → Ops Review** — activate Safe Journey, add a trusted contact, share a time-limited link, report a route deviation (advisory), review in the Safety Ops Console.

## Payment sandbox
A deterministic simulator (no real gateway). Choose an outcome at checkout: **success | fail | pending | timeout | duplicate**. No CVV / UPI PIN / banking credentials are ever stored. Payment↔booking↔seat-hold reconciliation is handled by a deterministic rules engine; the AI only explains, never decides money.

## Safety principles
Location sharing is consent-based, time-limited, revocable, audited. Anomaly detection (route deviation / unexpected stop) is **advisory** — it assists the passenger and ops team and never auto-labels a route as dangerous.

## API
Versioned under `/api/v1`. All protected routes use `Authorization: Bearer <token>`; requests carry an `X-Correlation-Id`; errors are structured `{ "error": { "code", "message" } }`. Critical transactions (login, search, seat hold/release, booking, payment, recovery, cancellation, refund, ticket, SOS, silent alert, trip sharing, safety incidents, AI tool calls, admin changes) are written to the `audit_events` collection.

## Testing
- Backend: 45/45 automated cases pass (auth, search, seat-hold lifecycle, payment + idempotency + recovery, cancellation/refund, tracking/ETA, AI tools, safety, portals, RBAC).
- Frontend: end-to-end happy paths verified (booking, payment rescue, role-based portals, bilingual toggle, AI chat, safety).

See `/app/memory/PRD.md` for the full implementation record and backlog.
