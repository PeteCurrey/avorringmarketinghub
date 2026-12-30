# DIRECTIVE 016 — HARDENING REPORT

**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**Final Migration SHA-256:** `7c4c838720eda6205d79fe5340361e29189dfc92fd7f2c6a55b32ccfc26b1cb1`  
**Target Project:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, PostgreSQL `17.12.0.012`)  
**Status:** Hardening complete and verified in PostgreSQL 17 staging. **Not applied to production.**

---

## 1. Blockers Resolved

1. **Strict Initial-Install Preflight (`0` Existing Objects):**
   - Queries `pg_class` (`relname LIKE 'marketing\_%'`), `pg_proc` (`proname LIKE 'marketing\_%'`), and `pg_trigger` (`tgname LIKE 'trg\_marketing\_%'`) and aborts if **any** partial, full, view, sequence, function, or trigger object already exists.
   - Verifies `public.control_records` is a `BASE TABLE` and `public.is_admin()` has exact zero-argument `boolean` signature.
   - Removed `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and silent trigger/policy skipping.
2. **Function Signature, Security & Privilege Hardening:**
   - `public.marketing_set_updated_at()`, `public.marketing_validate_job_transition()`, and `public.marketing_reserve_ai_budget(...)` are `SECURITY INVOKER` with `SET search_path = public`.
   - `EXECUTE` revoked from `PUBLIC`, `anon`, and `authenticated`; granted exclusively to `service_role`.
3. **Full Trigger & Policy Post-Creation Verification:**
   - Section 15 verifies all 44 `marketing_*` base tables (`relkind = 'r'`), 44 RLS-enabled tables, 44 `"Admins only"` policies (`cmd = 'ALL'`, `permissive = 'PERMISSIVE'`, `qual = 'is_admin()'`, `with_check = 'is_admin()'`), 15 `BEFORE UPDATE FOR EACH ROW` triggers (`tgenabled = 'O'`, `tgqual IS NULL`), and 3 `SECURITY INVOKER` functions with `search_path=public`.
4. **AI Budget UTC Boundaries & Argument Validation:**
   - UTC day/month boundaries computed as `(date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc')`.
   - Rejects `NULL` or blank `provider_key`, `feature_area`, `model_name`, negative `estimated_cost_pence` or `workflow_daily_cap_pence`, and `NULL` `p_is_essential`.
   - Added `reservation_status IN ('reserved', 'settled', 'failed', 'expired_reconciled')` on `marketing_api_usage` for stale reservation reconciliation.
5. **Additional Integrity Corrections:**
   - Composite FK `(competitor_id, domain_id)` with `ON DELETE SET NULL (domain_id)` on `marketing_competitor_changes`.
   - Non-negative performance counters on `marketing_campaign_snapshots` and `marketing_landing_page_snapshots`.
   - `idx_marketing_job_attempts_one_running` (`UNIQUE (job_id) WHERE status = 'running'`) + `trg_marketing_jobs_state_transition` state-machine trigger.
