# DATABASE SCHEMA COMPATIBILITY REPORT — DIRECTIVE 015

**Target Supabase Project:** `srwnksmwmnctpuntsdxf`  
**Existing Tables:** 70 (`public.*`)  
**Proposed Additive Tables:** 44 (`public.marketing_*`)

---

## 1. Compatibility & Non-Collision Verification

- **Live Inspection (`srwnksmwmnctpuntsdxf`):** `0` existing `marketing_*` tables, `0` `marketing_*` functions, `0` `idx_marketing_*` indexes.
- **Preflight Verification:** Checks all 44 expected table names against `information_schema.tables`—aborts on any partial or unexpected `marketing_*` table.
- **`public.is_admin()` Compatibility:** Verified exact zero-argument `boolean` signature on `srwnksmwmnctpuntsdxf` and enforced in preflight `DO $$` block.
- **Extensions:** Uses only PostgreSQL 17 core (`gen_random_uuid()`, `num_nonnulls()`, `pg_advisory_xact_lock()`, `hashtext()`) and `plpgsql`. Zero dependency on `pg_cron` or `pg_net`.

## 2. Reconciled Migration History

- `v1` (initial audit): 36 proposed tables.
- `v2` (Directive 014 + Hardening): expanded to 44 tables (`marketing_jobs`, `marketing_job_attempts`, `marketing_evidence_items`, `marketing_intelligence_links`, `marketing_campaign_snapshots`, `marketing_landing_page_snapshots`, `marketing_attribution_events`, `marketing_recommendations`).
- `v3` (Directive 015): added `BEGIN...COMMIT`, 44-table preflight manifest, `SECURITY INVOKER`, ownership/scoring/revenue/lock/date constraints, and `marketing_reserve_ai_budget()` (`SHA-256: 827c7fc26bad88be4bdb6abf6caa7dd886d3ff14ecb5aff22b269a0448a561fe`).
