# DIRECTIVE 017 — FINAL HARDENING REPORT

**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**Final Migration SHA-256:** `51a845d58d3e08362f59ac9eb9cff4e210c88cb536039a1d4fd2d6f38a319627`  
**Target Project:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, PostgreSQL `17.12`)  
**Status:** Hardening complete and verified in isolated PostgreSQL 17 staging. **Not applied to production.**

---

## 1. Corrections Implemented (A–F)

- **Correction A — Migration Installation Integrity:**
  - Removed all `IF NOT EXISTS` clauses from `CREATE TABLE`, `CREATE INDEX`, and `CREATE UNIQUE INDEX`.
  - Added deterministic transaction-scoped advisory lock (`pg_advisory_xact_lock(hashtext('avorria_marketing_foundation_202612300001'))`) immediately after `BEGIN;`.
  - Preflight fails closed if `anon`, `authenticated`, or `service_role` is missing, if `public.control_records` (`BASE TABLE`) or `public.is_admin()` (zero-argument `boolean`) is missing, or if any `public.marketing_*` relation/function or `trg_marketing_*` trigger already exists.
- **Correction B — Complete AI Budget Reservation Lifecycle:**
  - Added `expires_at`, `settled_at`, `reconciled_at`, and `reconciliation_reason` to `marketing_api_usage`, plus `ai_reservation_ttl_seconds` (default `300`) to `marketing_settings`.
  - Implemented `marketing_reserve_ai_budget(...)`, `marketing_settle_ai_budget(...)`, and `marketing_reconcile_expired_ai_reservations(...)` using `BIGINT` arithmetic, advisory locking, UTC day/month boundaries, idempotent settlement, and preservation of ambiguous `api_succeeded = true` reservations.
  - Global daily and monthly caps apply to all features, including essential features.
- **Correction C — Job Queue State & Worker Ownership:**
  - Added `worker_id`, `execution_generation`, `chk_marketing_jobs_running_lock`, and `chk_marketing_jobs_completed_timestamps` to `marketing_jobs`, plus `execution_generation`, `worker_id`, `lock_token` to `marketing_job_attempts`.
  - Implemented `marketing_claim_next_job(...)`, fenced `marketing_complete_job(...)` (validating `worker_id`, `lock_token`, `execution_generation`, and `locked_until >= now()`), and `marketing_recover_expired_jobs()`.
- **Correction D — Security, Policies & Trigger Verification:**
  - Section 15 verifies all 44 base tables, 44 RLS-enabled tables, 44 `"Admins only"` policies (`cmd = 'ALL'`, `permissive = 'PERMISSIVE'`, `roles = '{public}'`, `qual = 'is_admin()'`, `with_check = 'is_admin()'`), 15 `trg_marketing_*_updated_at` triggers (`tgfoid = 'public.marketing_set_updated_at()'::regprocedure`), `trg_marketing_jobs_state_transition`, and all 8 `SECURITY INVOKER` functions (`search_path=public`, `EXECUTE` revoked from `PUBLIC`/`anon`/`authenticated` and granted solely to `service_role`).
