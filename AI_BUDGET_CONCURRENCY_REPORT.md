# AI BUDGET CONCURRENCY REPORT — DIRECTIVE 015

**Implementation:** `src/lib/ai/budget.ts`, `public.marketing_reserve_ai_budget(...)` in `202612300001_marketing_intelligence_foundation.sql`  
**Test Evidence:** `tests/budget.test.ts` (2/2 passed) & `tests/staging-db.test.ts` (PostgreSQL 17 atomic reservation test)

---

## 1. Atomic Reservation Mechanism

1. Before any OpenAI Responses API call, the server calls `public.marketing_reserve_ai_budget(provider_key, feature_area, model_name, estimated_cost_pence, workflow_daily_cap_pence, is_essential)`.
2. The function acquires `pg_advisory_xact_lock(hashtext('marketing_ai_budget'))`, serialising concurrent budget checks across all Cloudflare Worker isolates.
3. It reads `ai_max_daily_spend_pence` and `ai_max_monthly_spend_pence` from `marketing_settings` (failing closed if unavailable), sums current UTC day/month spend in `marketing_api_usage`, and checks optional per-workflow daily caps for non-essential jobs.
4. Only if all caps pass does it insert a reservation row into `marketing_api_usage` and return `allowed = true, reservation_id`.
5. Actual token counts and reconciled cost are updated on `reservation_id` after the OpenAI call completes (including failed/retried attempts).
