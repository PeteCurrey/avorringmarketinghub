# UPDATED PRODUCTION MIGRATION & ROLLBACK RUNBOOK — DIRECTIVE 018

**Target Supabase Project:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, PostgreSQL `17.12`)  
**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**Expected SHA-256:** `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`  
**AUTHORISATION:** **Production execution is `NO-GO` until multi-session concurrency test (`tests/pg17-concurrency.mjs`) passes on staging and owner gives explicit approval.**

---

## 1. Required Pre-Approval Staging Gate
Run the independent-session concurrency test against an isolated PostgreSQL 17 staging database or Supabase branch:
```bash
STAGING_POSTGRES_URL="postgres://..." node tests/pg17-concurrency.mjs
```

## 2. Production Pre-Deployment Inspection
1. Verify `shasum -a 256 supabase/migrations/202612300001_marketing_intelligence_foundation.sql` equals `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`.
2. Confirm `srwnksmwmnctpuntsdxf` is `ACTIVE_HEALTHY` and has `0` existing `public.marketing_*` objects.

## 3. Post-Migration Verification
- Expect `44` base tables, `44` RLS-enabled tables, `44` `"Admins only"` policies, `15` `trg_marketing_*_updated_at` triggers, `1` `trg_marketing_jobs_state_transition` trigger, and `10` `SECURITY INVOKER` functions (`service_role` execute only).

## 4. Object-Specific Rollback (No Broad `CASCADE`)
1. Verify zero external FKs reference `public.marketing_*`.
2. Drop triggers, drop all 44 `marketing_*` tables in reverse dependency order without `CASCADE`, and drop all 10 `marketing_*` functions by signature.
