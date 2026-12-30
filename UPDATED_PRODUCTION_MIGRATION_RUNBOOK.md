# UPDATED PRODUCTION MIGRATION & ROLLBACK RUNBOOK — DIRECTIVE 017

**Target Supabase Project:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, PostgreSQL `17.12`)  
**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**Expected SHA-256:** `51a845d58d3e08362f59ac9eb9cff4e210c88cb536039a1d4fd2d6f38a319627`  
**AUTHORISATION:** **Production execution requires separate explicit owner approval.**

---

## 1. Pre-Deployment Inspection & Backup
1. Verify `srwnksmwmnctpuntsdxf` status is `ACTIVE_HEALTHY` and confirm Supabase daily backup/PITR is current.
2. Verify `shasum -a 256 supabase/migrations/202612300001_marketing_intelligence_foundation.sql` equals `51a845d58d3e08362f59ac9eb9cff4e210c88cb536039a1d4fd2d6f38a319627`.
3. Confirm `0` existing `public.marketing_*` relations, functions, or `trg_marketing_*` triggers exist on `srwnksmwmnctpuntsdxf`.

## 2. Execution Method
Execute `supabase/migrations/202612300001_marketing_intelligence_foundation.sql` once via Supabase `apply_migration` or SQL Editor (runs inside `BEGIN; ... COMMIT;` under `pg_advisory_xact_lock`).

## 3. Post-Migration Verification Queries
- **Object Counts:** Expect `44` base tables (`relkind = 'r'`), `44` RLS-enabled tables, `44` `"Admins only"` policies, `15` `trg_marketing_*_updated_at` triggers, `1` `trg_marketing_jobs_state_transition` trigger, `8` `SECURITY INVOKER` functions.
- **Security:** Confirm `has_function_privilege('anon', ...)` and `has_function_privilege('authenticated', ...)` are `false` for all 8 `marketing_*` functions, and `true` for `service_role`.
- **AI Budget & Queue:** Confirm `marketing_settings` has `1` row (`default`) and `marketing_automations` has `12` rows (all `enabled = false`).
- **Existing Operational Data:** Confirm `control_records` (31 rows) and `intake_requests` (4 rows) are untouched.

## 4. Abort Conditions
Abort immediately (the transaction rolls back automatically) if preflight raises an exception, any post-check count mismatches, or any unexpected error occurs.

## 5. Object-Specific Rollback Procedure (No Broad `CASCADE`)
1. Verify zero external non-marketing FKs reference `public.marketing_*`.
2. Drop triggers (`trg_marketing_jobs_state_transition`, `trg_marketing_*_updated_at`).
3. Drop all 44 `public.marketing_*` tables in reverse dependency order without `CASCADE`.
4. Drop all 8 `public.marketing_*` functions explicitly by signature.
