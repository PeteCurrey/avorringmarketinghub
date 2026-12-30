# FINAL DATABASE HARDENING REPORT — DIRECTIVE 015

**Target Supabase Project:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, `eu-west-1`, PostgreSQL `17.12.0.012`)  
**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql` (1,153 lines)  
**Migration SHA-256:** `827c7fc26bad88be4bdb6abf6caa7dd886d3ff14ecb5aff22b269a0448a561fe`  
**Status:** Hardening complete and verified in isolated PostgreSQL 17 staging. **Not applied to production.**

---

## 1. Hardening Scope Completed

1. **Explicit Transactional Execution:** Wrapped the entire migration in `BEGIN; ... COMMIT;`.
2. **Full 44-Table Preflight Manifest:** Replaced the 3-column check with an exact 44-table manifest check (`missing_tables` and `unexpected_tables`), exact `public.is_admin()` zero-argument `boolean` signature verification, `public.control_records` presence verification, and `public.marketing_set_updated_at()` signature/security-mode verification.
3. **Principle of Least Privilege (`SECURITY INVOKER`):** Converted `marketing_set_updated_at()` and `marketing_reserve_ai_budget()` to `SECURITY INVOKER` with `SET search_path = public` and `REVOKE ALL ... FROM PUBLIC`.
4. **Database Integrity Constraints Added:**
   - `marketing_intelligence_links`: `num_nonnulls(evidence_id, article_id, competitor_change_id, event_id, keyword_opportunity_id) = 1`
   - `marketing_competitor_snapshots`: composite FK `(competitor_id, domain_id)` referencing `marketing_competitor_domains(competitor_id, id)`
   - `marketing_opportunities`: `chk_marketing_opportunities_scoring_complete` and `chk_marketing_opportunities_revenue_range` (`min <= max`)
   - `marketing_job_attempts`: `UNIQUE (job_id, attempt_number)`, `attempt_number >= 1`, `duration_ms >= 0`
   - `marketing_jobs`: `attempt_count <= max_attempts` and `chk_marketing_jobs_running_lock` (`status <> 'running' OR (locked_until IS NOT NULL AND lock_token IS NOT NULL)`)
   - `marketing_api_usage`, `marketing_social_posts`, `marketing_social_snapshots`: non-negative integer/metric checks
   - `marketing_events` & `marketing_campaigns`: `end_date >= start_date`
5. **Attribution Validation:** Added `src/lib/attribution/validate.ts` (`verifyAuthoritativeSourceExists`, `recordValidatedAttribution`) to verify `source_table` and `source_record_id` exist before recording non-PII attribution.

---

## 2. Verification Summary

- `pnpm typecheck`: **0 errors**
- `pnpm lint`: **0 errors** (2 warnings in `open-next.config.ts` and `postcss.config.mjs` — `import/no-anonymous-default-export` on standard framework config files)
- `pnpm test -- --reporter=verbose`: **3/3 files, 8/8 tests passed** against isolated PostgreSQL 17 (`@electric-sql/pglite` `0.6.4`)
- `npx next build`: **Succeeded** (16 routes compiled cleanly)

---

## 3. Production Impact & Rollback Strategy

- **Existing Tables Modified:** `0` of 70 existing Avorria tables.
- **Rollback Strategy (if ever required post-approval):** Since every object is strictly prefixed `marketing_` (`public.marketing_*` tables, `trg_marketing_*`, `idx_marketing_*`, `marketing_set_updated_at()`, `marketing_reserve_ai_budget()`), a clean rollback drops only `public.marketing_*` tables (`CASCADE`) and the two `marketing_*` functions without touching any existing Avorria operational table.
