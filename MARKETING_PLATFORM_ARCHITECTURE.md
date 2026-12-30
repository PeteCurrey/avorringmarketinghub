# AVORRIA MARKETING INTELLIGENCE — SYSTEM ARCHITECTURE

**Application:** Avorria Marketing Intelligence & Growth Centre (`marketing.avorria.com`)  
**Repository:** `https://github.com/PeteCurrey/avorringmarketinghub.git`  
**Hosting:** Cloudflare Workers (`@opennextjs/cloudflare` + `wrangler`)  
**Database & Auth Store:** Existing Avorria Performance Supabase (`srwnksmwmnctpuntsdxf`, `eu-west-1`)  
**AI Engine:** OpenAI Responses API

---

## 1. High-Level Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                   Cloudflare Edge & Workers                          │
│                   marketing.avorria.com                              │
│                                                                      │
│  ┌─────────────────────────┐      ┌───────────────────────────────┐  │
│  │  Next.js 15 App Router  │      │   cloudflare/worker.js        │  │
│  │  (@opennextjs/cloudflare│◄─────┤   scheduled(event, env, ctx)  │  │
│  │   + React 19 + TW v4)   │      │   (Cloudflare Cron Triggers)  │  │
│  └───────────┬─────────────┘      └───────────────────────────────┘  │
│              │                                                       │
│              ▼                                                       │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Server-Side Domain & Provider Layer (src/lib/)                │  │
│  │  • Owner Auth (control_records staff, role='owner')            │  │
│  │  • Morgan AI Service (OpenAI Responses API + web_search)       │  │
│  │  • Competitor Monitor (fetch + normalise + SHA-256 hash diff)  │  │
│  │  • Industry Radar (RSS/Atom/HTML parser + canonical dedupe)    │  │
│  │  • Provider Adapters (GSC, GA4, GBP, Semrush, Ahrefs, Social)  │  │
│  │  • Attribution Engine (first-party Avorria bookings & ledger)  │  │
│  │  • Cost & Rate Guardrails (daily/monthly spend caps)           │  │
│  └───────────┬────────────────────────────────────┬───────────────┘  │
└──────────────┼────────────────────────────────────┼──────────────────┘
               │                                    │
               ▼                                    ▼
┌──────────────────────────────┐     ┌─────────────────────────────────┐
│  Supabase (srwnksmwmnctpuntsdxf)   │  External APIs (Server-Side)    │
│  • Existing Avorria Tables   │     │  • OpenAI Responses API         │
│    (read-only integration)   │     │  • Resend (alerts & digests)    │
│  • Additive marketing_*      │     │  • GSC / GA4 / GBP / Semrush /  │
│    tables (RLS protected)    │     │    Ahrefs / Social APIs         │
└──────────────────────────────┘     └─────────────────────────────────┘
```

---

## 2. Cloudflare Deployment Topology

Consistent with `avorriaperformance`, `marketing.avorria.com` deploys exclusively to **Cloudflare Workers**:

- **Build Pipeline:** `opennextjs-cloudflare build` compiles Next.js 15 into `.open-next/worker.js` and `.open-next/assets`.
- **Entrypoint (`cloudflare/worker.js`):**
  - `fetch(request, env, ctx)`: Delegates to `.open-next/worker.js` with strict security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin`, `Robots: noindex, nofollow` since the entire app is private).
  - `scheduled(event, env, ctx)`: Maps Cloudflare Cron expressions in `wrangler.jsonc` to internal `/api/cron/dispatch` endpoints authenticated with `Bearer ${env.CRON_SECRET}`.
- **Configuration (`wrangler.jsonc`):**
  - `name`: `"avorria-marketing-hub"`
  - `compatibility_flags`: `["nodejs_compat", "global_fetch_strictly_public"]`
  - `keep_vars`: `true` (dashboard secrets/vars preserved across deploys)
  - `observability`: `{ "enabled": true }`

---

## 3. Application Route Map

All routes except `/login` and `/api/health` + `/api/cron/*` (bearer-protected) require an authenticated active `owner` session:

| Route | Nav Label | Purpose |
| :--- | :--- | :--- |
| `/admin` (and `/` redirect) | **Today** | Marketing Command Centre: greeting, KPIs, performance, timeline, needs attention, events, Morgan's daily briefing |
| `/ask` | **Ask Morgan** | Conversational AI strategist, 10 research workflows, persistent threads, saved reports, evidence citations |
| `/intelligence` | **Intelligence** | Unified intelligence feed, brand & reputation mentions, AI search visibility tracker |
| `/competitors` | **Competitors** | Competitor profiles, domain monitoring, SHA-256 change history, 30/90/180/365-day comparisons |
| `/search` | **Search & SEO** | Keyword database, CSV import/export, ranking tracker, GSC/GA4/Semrush/Ahrefs status, content opportunities |
| `/social` | **Social** | Monitored accounts, public competitor posts vs Avorria analytics, content calendar (draft-only) |
| `/industry` | **Industry Radar** | Configurable cycling news sources, deduplicated articles, and integrated Cycling Events Calendar (list/calendar/map) |
| `/campaigns` | **Campaigns** | Campaign management, UTM tracking, Morgan Content Studio (drafts requiring owner approval) |
| `/analytics` | **Analytics** | Marketing-to-revenue attribution connecting GA4/GSC with first-party Avorria bookings, enquiries, and ledger |
| `/opportunities` | **Business Opportunities** | Commercial pipeline (fleets, bike parks, employers, Cycle to Work, insurers, clubs) with manual qualification |
| `/settings` | **Settings** | General, Competitors, Keywords, Sources, Social, Events, AI & Spend Caps, Integrations, Automations, Data & Cost Management |

---

## 4. Provider Abstraction & Graceful Degradation

Every external provider implements a typed adapter interface under `src/lib/providers/`:

- **Connection State Machine:** `not_configured` → `configured_untested` → `connected` | `error` | `expired`.
- **No Silent Fakes:** If a provider (e.g., Semrush, Ahrefs, GSC, GA4) is `not_configured` or `error`, UI panels render an explicit integration status banner with a link to `/settings?tab=integrations` rather than zeroed-out or fabricated numbers.
- **Data Provenance:** Every intelligence record stores `source_provider`, `source_url`, `confidence_level` (`verified_fact` | `third_party_estimate` | `ai_interpretation`), `collected_at`, and `published_at`.

---

## 5. Morgan AI Architecture (OpenAI Responses API)

- **Endpoint:** Server-side `POST https://api.openai.com/v1/responses` using `OPENAI_API_KEY` (never exposed to browser).
- **Capabilities:**
  - Built-in `web_search` tool for live cycling industry, competitor, and event research with URL citations.
  - Internal read-only data context functions (fetching Avorria services, recent bookings summary, tracked competitors, keywords, and industry articles) gated by `marketing_settings.ai_data_permissions`.
  - Structured output schema enforcing separation of:
    1. `verified_facts` (with source URLs & timestamps)
    2. `third_party_estimates`
    3. `ai_interpretation`
    4. `recommendations`
- **Cost & Spend Controls:** Before every OpenAI call, `checkAiBudget()` verifies daily and monthly spend in `marketing_api_usage` against limits in `marketing_settings`. Non-essential scheduled AI jobs are skipped automatically if caps are reached.

---

## 6. Automation & Reliability Architecture

1. **Cron Trigger (Cloudflare Workers)** → `POST /api/cron/dispatch` (verified via `CRON_SECRET`).
2. **Execution Lock:** Acquires a lease row / lock timestamp in `marketing_automations` (`locked_until`, `lock_token`) so overlapping runs never process the same job or create duplicate records.
3. **Idempotency & Deduplication:**
   - Competitor pages: Normalised text → SHA-256 `content_hash` compared to latest snapshot; alerts created only on meaningful change.
   - Industry articles: Canonicalised URL + title/content fingerprint unique constraint prevents duplicate stories.
4. **Retries & Failure Reporting:** Exponential backoff metadata in `marketing_automation_runs`; failed runs create a `marketing_notifications` alert and update integration health.
