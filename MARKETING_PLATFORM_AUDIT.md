# AVORRIA MARKETING INTELLIGENCE — ENVIRONMENT AUDIT

**Project:** Avorria Performance Engineering  
**Target Application:** Avorria Marketing Intelligence & Growth Centre (`marketing.avorria.com`)  
**Audited Repository (Read-Only):** `https://github.com/PeteCurrey/avorriaperformance`  
**Supabase Project:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, `eu-west-1`, PostgreSQL `17.12.0.012`, `ACTIVE_HEALTHY`)  
**Audit Date:** 2026-12-30  
**Status:** Read-only audit complete. No production database changes or migrations have been applied.

---

## 1. Existing Application Architecture (`avorriaperformance`)

The existing Avorria Performance platform is a production Next.js application deployed on **Cloudflare Workers**, not Vercel:

- **Framework & Runtime:** Next.js `15.3.2` (App Router), React `19.1.0`, TypeScript `5.8.3`, Tailwind CSS `4.1.7`, Zod `3.25.0`, Lucide React `0.511.0`.
- **Cloudflare Deployment:** Wired via `@opennextjs/cloudflare` (`1.21.2`) and `wrangler` (`4.177.0`).
  - `wrangler.jsonc`: Worker name `avorriaperformance`, `main: "cloudflare/worker.js"`, `compatibility_date: "2026-12-01"`, `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`, `ASSETS`, `IMAGES`, `CF_VERSION_METADATA`, and cron triggers (`0 6 * * *`, `0 8 * * *`).
  - `open-next.config.ts`: Uses `defineCloudflareConfig()` with `buildCommand: "npx next build"`.
  - `cloudflare/worker.js`: Wraps `.open-next/worker.js` with edge caching (`cloudflare/edge.js`) and `scheduled(event, env, ctx)` dispatching authenticated `Bearer ${env.CRON_SECRET}` requests to internal API routes.
- **Testing:** Vitest (`3.1.3`) for unit tests and Playwright (`1.52.0`) for E2E tests.

---

## 2. Existing Supabase Configuration & Schema

- **Project:** `srwnksmwmnctpuntsdxf` (`eu-west-1`), PostgreSQL `17.12.0.012`.
- **Extensions Installed:** `plpgsql` (`1.0`), `supabase_vault` (`0.3.2`), `pgcrypto` (`1.3`), `pg_stat_statements` (`1.11`), `uuid-ossp` (`1.1`). Note: `pg_cron` and `pg_net` are **not** currently installed.
- **Migration Tracking:** `supabase_migrations` is currently empty (`[]`), indicating that the 20 SQL files in `avorriaperformance/supabase/migrations/` (`0001`–`0020`) were applied directly rather than via tracked CLI migrations.
- **Edge Functions:** None currently deployed (`functions: []`).
- **Public Schema Tables:** 70 tables exist in `public`, all with Row Level Security (`rls_enabled = true`).

### Actively Populated Operational Tables
| Table | Rows | Contents / Purpose |
| :--- | :---: | :--- |
| `public.control_records` | 31 | Active JSON-backed control store for `/admin`: `audit` (11), `chats` (6), `clients` (2), `gifts` (1), `holds` (2), `jobs` (2), `settings` (5), `staff` (2). |
| `public.intake_requests` | 4 | Public form submissions: `booking` (`new`: 2), `enquiry` (`closed`: 1), `care_interest` (`closed`: 1). |
| `public.fitout_*` | 284 | Workshop & van fitout inventory (`fitout_items`: 220, `fitout_categories`: 16, `fitout_tasks`: 16, `fitout_locations`: 14, `fitout_zones`: 9, `fitout_vehicle_readiness_items`: 8, `fitout_vehicles`: 1). |

### Relational Tables (Currently 0 Rows, Ready for Integration)
The schema also includes structured relational tables with RLS enabled:
- **Core & Identity:** `profiles`, `services`, `bicycles`, `service_records`, `booking_requests`, `ownership_transfers`, `audit_logs`
- **Subscriptions & Revenue:** `membership_subscriptions`, `membership_plans_config`, `service_plan_entitlements`, `service_plans_config`, `promotional_codes`, `entitlement_transactions`, `subscription_invoices`, `stripe_webhook_events`, `financial_ledger_entries`, `operating_expenses`
- **Operations & Fleet:** `engineering_jobs`, `job_status_history`, `job_inspections`, `job_variations`, `job_quality_reviews`, `workshop_resources`, `inventory_items`, `inventory_movements`, `purchase_requests`, `fleet_organisations`, `organisation_members`, `fleet_locations`, `fleet_defects`, `fleet_contracts`, `fleet_service_requests`, `fleet_notifications`
- **Events:** `events`, `event_ticket_types`, `event_registrations`, `event_feedback`, `corporate_event_enquiries`
- **Existing AI:** `ai_diagnostic_logs`, `ai_conversations`, `ai_messages`, `ai_recommendations`, `ai_usage_transactions`

---

## 3. Reusable Database Entities for Marketing Intelligence

`marketing.avorria.com` will **read** (and never destructively modify or duplicate) the following existing entities:
1. **`public.control_records` (`collection = 'staff'`)** — Owner authentication and identity verification.
2. **`public.control_records` (`collection = 'settings'`)** — Business identity (`legalName`, `companyNumber`, `address`, `phone`, `email`), social links (`facebook`, `instagram`, `youtube`, `googleReview`), and growth settings.
3. **`public.control_records` (`collection = 'jobs'`, `'clients'`, `'invoices'`, `'quotes'`, `'chats'`, `'careplans'`, `'tracker_orders'`)** — First-party booking, enquiry, customer, and revenue source of truth for marketing attribution.
4. **`public.intake_requests`** — First-party bookings, enquiries, and care-plan interest leads.
5. **Relational tables (`public.booking_requests`, `public.engineering_jobs`, `public.financial_ledger_entries`, `public.services`, `public.events`)** — Queried alongside `control_records` so attribution covers both current control-store records and relational records as they populate.

---

## 4. Existing Authentication & Owner Permissions

`avorriaperformance` uses two separate authentication mechanisms:
1. **Customer / Portal Auth (`src/lib/auth.ts`):** HMAC-SHA256 `avorria_session` cookie + `auth.users` (1 row) / `public.profiles` (0 rows). `public.is_admin()` checks `public.profiles.role = 'admin'`.
2. **Admin / Staff Auth (`src/lib/control/staff.ts`):** HMAC-SHA256 `avorria_staff` cookie signed with `AVORRIA_AUTH_SECRET`, backed by `public.control_records` (`collection = 'staff'`) with `scrypt` password hashing (`salt:hash`), `sessionVersion` invalidation, and login lockout protection.
   - Current staff rows in production:
     - `staff-first-owner`: `Peter Currey`, `role: "owner"`, `active: true`
     - `dacd3255-9fda-48dc-b953-84e0be9bd9ef`: `Test Engineer`, `role: "technician"`, `active: true`

**Integration Decision for `marketing.avorria.com`:**
- Authenticate directly against `public.control_records` (`collection = 'staff'`) using the same `scrypt` verification and `AVORRIA_AUTH_SECRET` HMAC cookie pattern (`avorria_marketing_staff` or shared `avorria_staff` on `.avorria.com`), **strictly requiring `role === "owner"` and `active === true`**.
- Technicians and non-owner staff are explicitly denied access server-side on every page, Server Action, and API route.
- No public sign-up route will exist.

---

## 5. Existing AI, Notifications, Analytics & Design System

- **Existing AI:** `avorriaperformance` uses `@anthropic-ai/sdk` (`ANTHROPIC_API_KEY`) for Robin (customer chat) and Morgan (admin assistant). `marketing.avorria.com` will use the **OpenAI Responses API** (`OPENAI_API_KEY`) as specified in the Master Build Directive, with strict server-side execution and budget caps.
- **Existing Notifications:** Resend HTTP API (`RESEND_API_KEY`, `EMAIL_FROM`, `BOOKINGS_ALERT_EMAIL`) with `Idempotency-Key` headers and retry logic in `src/lib/notify.ts`. `marketing.avorria.com` can reuse the same Resend pattern for high-priority alerts and daily/weekly digests.
- **Existing Analytics:** Public site (`avorriaperformance`) loads Google Tag Manager (`GTM-K6NGZT2G`) and GA4 (`G-9PL99SVQKN`) only after visitor cookie consent (`avorria_cookies`), and never on private `/admin` paths.
- **Design Tokens (`src/app/globals.css` `.desk` theme & `AvorriaWordmark.tsx`):**
  - Background: `#dfdfdc` (`--page`) with radial `#efefed` top wash
  - Surfaces: `#efefed` / `#f4f4f2` (`--raised`), `#dcdcd8` (`--panel`)
  - Text: `#0e1010` (`--ink`), `#4f5453` (`--muted`)
  - Borders: `#cfcfca` (`--line`)
  - Accents: `#55612c` (`--accent`, muted olive/sage), `#111313` (`--accent-fill`, obsidian primary buttons with `#ffffff` `--on-fill`)
  - Radius & Elevation: `--card: 22px`, `--lift` and `--lift-high` subtle inset/drop shadows
  - Typography: `Work Sans` weights `200` and `300` (`font-synthesis: none`)
  - Brand Asset: `AvorriaWordmark` SVG (`variant="word" | "full"`).

---

## 6. Proposed Application Architecture (Summary)

- **Hosting:** Independent Next.js 15 + React 19 + Tailwind CSS v4 application deployed to **Cloudflare Workers** via `@opennextjs/cloudflare` and `wrangler.jsonc` at `marketing.avorria.com`.
- **Background Automation:** Cloudflare Workers `scheduled(event, env, ctx)` Cron Triggers in `cloudflare/worker.js` calling authenticated `/api/cron/*` endpoints on `marketing.avorria.com` (with execution locking, idempotency keys, retries, and cost caps stored in Supabase).
- **Database:** Strictly additive `public.marketing_*` tables in Supabase project `srwnksmwmnctpuntsdxf` with RLS enabled (default-deny for `anon`/`authenticated`, accessed via `SUPABASE_SERVICE_ROLE_KEY` in verified owner-only server routes/actions, plus `is_admin()` policies).

---

## 7. External Integrations Required

1. **Core (Required for Phase 1 & 5):**
   - Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)
   - OpenAI Responses API (`OPENAI_API_KEY`) — for Morgan AI & research workflows
   - Resend (`RESEND_API_KEY`, `EMAIL_FROM`, `MARKETING_ALERT_EMAIL`) — for alert digests
2. **Optional / Configurable Providers (Phases 3, 4, 6):**
   - Google Search Console API (OAuth / Service Account)
   - Google Analytics 4 Data API (`G-9PL99SVQKN`)
   - Google Business Profile API
   - Semrush API / Ahrefs API (including Brand Radar)
   - Meta Graph API (Instagram / Facebook), YouTube Data API, TikTok API, X API, Reddit API (only where authorised)

Every unconfigured integration must clearly display **"Not connected"** rather than empty charts or fabricated metrics.

---

## 8. Security Considerations

- **Owner-Only Access:** Enforce `role === "owner" && active === true` in Next.js middleware/proxy, Server Components, Server Actions, and API routes.
- **Secret Isolation:** All Supabase `service_role` keys, OpenAI API keys, Resend keys, and OAuth/provider tokens live strictly in Cloudflare Worker secrets (`wrangler secret`) or encrypted server-side storage—never exposed to the client bundle.
- **Cron Protection:** `/api/cron/*` routes require `Authorization: Bearer ${CRON_SECRET}` with constant-time comparison.
- **Audit Logging:** Every destructive action, setting change, integration change, and AI spend event is recorded in `marketing_audit_logs` and `marketing_api_usage`.

---

## 9. Implementation Phases

- **Phase 1 — Foundation:** Cloudflare + OpenNext + Next.js 15 scaffold, `.desk` design system, owner-only auth against `control_records`, 11-item navigation shell, `/admin` Command Centre shell, additive DB migrations (pending approval), `/settings` foundation.
- **Phase 2 — Intelligence Foundation:** Competitor CRUD + normalised content-hash change detection, Industry Radar source CRUD + RSS/web collection + deduplication, Cycling Events calendar (list/calendar/map), Notification engine.
- **Phase 3 — SEO Intelligence:** Keyword database + CSV import/export, GSC/GA4/GBP/Semrush/Ahrefs provider adapters, ranking history, content opportunity engine.
- **Phase 4 — Social Intelligence:** Monitored social accounts, public vs authenticated analytics separation, social content calendar (draft-only until owner approval).
- **Phase 5 — Morgan AI:** OpenAI Responses API integration, web search & 10 structured research workflows, evidence-tiered outputs (Verified Facts / Third-Party Estimates / AI Interpretation / Recommendations), daily briefings.
- **Phase 6 — Growth & Commercial Intelligence:** Campaign & Content Studio, Marketing-to-Revenue attribution (linking `control_records` + `intake_requests` + relational bookings/ledger), Commercial Opportunity pipeline, AI Search Visibility tracker.
- **Phase 7 — Automation & Production Readiness:** Cloudflare Cron workflows, locking/retries/backoff, AI & API cost caps, data retention/export, full security & RLS audit, test suite, and Cloudflare production deployment.
