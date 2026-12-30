# DIRECTIVE 018 — AI RECOVERY VERIFICATION

**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**SHA-256:** `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`

---

## 1. What Was Wrong
- Ambiguous reservations (`api_succeeded = true` where settlement failed) were preserved by `marketing_reconcile_expired_ai_reservations()`, but had no recovery function to settle them after expiry.
- Unknown outcomes (neither `api_succeeded` nor `api_failed` confirmed) were previously auto-released to `expired_reconciled`.

## 2. What Was Changed
- **`public.marketing_mark_ai_api_success(...)`:** Idempotently records `api_succeeded = true`, `api_succeeded_at`, and diagnostic usage metadata against the exact `reservation_id` immediately upon provider response.
- **`public.marketing_recover_ai_reservation(...)`:** Dedicated `SECURITY INVOKER` recovery function (`service_role` only) using `pg_advisory_xact_lock` + `SELECT ... FOR UPDATE`. Verifies `reservation_status = 'reserved'`, verified `api_succeeded = true`, and expired `expires_at <= now()`, then settles actual cost/tokens and records `settled_at`, `reconciled_at`, and `reconciliation_reason`. Rejects duplicate recovery.
- **`public.marketing_reconcile_expired_ai_reservations(...)`:** Preserves both `api_succeeded = true` (`preserved_ambiguous_count`) and unknown outcomes (`preserved_unknown_count`, recording `ambiguity_reason` in metadata). Only auto-reconciles confirmed `api_failed = true` reservations.
- **Application Wrapper (`src/lib/ai/budget.ts`):** `executeWithAiBudget()` reserves budget → calls provider → calls `markAiApiSuccess()` → calls `settleAiBudget()`, or settles as `'failed'` on confirmed provider error.
