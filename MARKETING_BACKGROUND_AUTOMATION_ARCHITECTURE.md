# AVORRIA MARKETING INTELLIGENCE — BACKGROUND AUTOMATION ARCHITECTURE

**Runtime:** Cloudflare Workers (`@opennextjs/cloudflare` + `wrangler.jsonc`)  
**Existing Reference:** `avorriaperformance/cloudflare/worker.js` (`scheduled(event, env, ctx)`)

---

## 1. Existing `scheduled(event, env, ctx)` Analysis

In `avorriaperformance/cloudflare/worker.js`:
- `wrangler.jsonc` declares `"triggers": { "crons": ["0 6 * * *", "0 8 * * *"] }`.
- `scheduled(event, env, ctx)` maps `event.cron` to an internal Next.js route (`/api/cron/office`, `/api/cron/offers`), attaches `Authorization: Bearer ${env.CRON_SECRET}`, and calls `site.fetch(request, env, ctx)`.

**Constraint:** A single Cloudflare Worker HTTP invocation has CPU and wall-clock limits (especially on standard/free Worker plans) and **cannot** run 20+ sequential competitor scrapes, RSS fetches, and OpenAI Responses API calls inside one synchronous request.

---

## 2. Scalable Cloudflare Background Processing Design

### A. Job Scheduling (Two-Tier Pattern)
1. **Cloudflare Cron Triggers (`wrangler.jsonc`):**
   - `"*/15 * * * *"` (every 15 minutes): Dispatcher tick → `/api/cron/dispatch`
   - `"30 7 * * *"` (07:30 UTC): Daily Morgan Briefing & Morning Digest → `/api/cron/briefing`
2. **Dispatcher (`/api/cron/dispatch`):**
   - Authenticates `Authorization: Bearer ${CRON_SECRET}` (constant-time comparison).
   - Queries `marketing_automations` where `enabled = true` and `(next_run_at IS NULL OR next_run_at <= now())` and `(locked_until IS NULL OR locked_until < now())`.
   - Processes **at most 1–2 due automations per tick** (or enqueues work items) to stay well within Worker execution limits.

### B. Execution Locking & Idempotency
- **Atomic Lease Lock:** Before starting work, the dispatcher executes an atomic conditional update on `marketing_automations`:
  `UPDATE marketing_automations SET locked_until = now() + interval '5 minutes', lock_token = $uuid, last_status = 'running' WHERE id = $id AND (locked_until IS NULL OR locked_until < now())`.
  Only the Worker that wins the row update executes the job.
- **Idempotency:**
  - Competitor snapshots compare SHA-256 `content_hash` against the latest snapshot; unchanged pages produce **zero** `marketing_competitor_changes` or `marketing_notifications` rows.
  - Industry articles enforce `UNIQUE (canonical_url)` and `UNIQUE (content_fingerprint)`.

### C. Job Queue & Long-Running Workloads
- **Phase 1–6 (Zero extra infra required):** Chunked batch processing per 15-minute cron tick (e.g., max 5 competitor URLs or 5 RSS feeds per tick, tracked by `last_checked_at ASC NULLS FIRST`).
- **Phase 7 Scale-Up (Optional Cloudflare Queues):** If the monitored source/competitor count grows beyond what fits in a single Worker invocation (<30s), introduce a **Cloudflare Queue** (`avorria-marketing-jobs` producer in `/api/cron/dispatch`, consumer `queue(batch, env, ctx)` in `cloudflare/worker.js`) so each URL/feed/AI research task runs in its own isolated consumer invocation.

### D. Retries, Backoff, Concurrency & Rate Limits
- **Retries & Backoff:** Failed runs record `attempt` and `error_message` in `marketing_automation_runs`. `next_run_at` is backed off (`15m → 60m → 240m`). After 3 consecutive failures, a `high` priority alert is written to `marketing_notifications`.
- **Concurrency & Provider Rate Limits:** Sequential per-provider processing with explicit `AbortSignal.timeout(8000)` per external HTTP fetch and per-provider cooldown timestamps stored in `marketing_integrations.config_metadata`.

### E. API Cost Controls
- Before any paid OpenAI or external SEO API call, `checkAiBudget()` sums `estimated_cost_pence` in `marketing_api_usage` for the current UTC day and month against `marketing_settings.ai_max_daily_spend_pence` and `ai_max_monthly_spend_pence`.
- If a cap is reached, non-essential scheduled jobs record `status = 'skipped_budget'` and emit a budget notification rather than spending over limit.
