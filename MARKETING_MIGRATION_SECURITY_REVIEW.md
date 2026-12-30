# AVORRIA MARKETING INTELLIGENCE — MIGRATION SECURITY REVIEW & GO/NO-GO

**Reviewed File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql` (Hardened v2)  
**Target Database:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, PostgreSQL `17.12.0.012`)  
**Status:** Static security review complete. Migration has **not** been applied remotely.

---

## 1. Hardening Fixes Applied (v1 → v2 Object-by-Object Comparison)

| Object / Pattern | Original Draft (v1) | Hardened Migration (v2) | Reason |
| :--- | :--- | :--- | :--- |
| **Preflight checks** | None | `DO $$` block verifying `public.control_records` & `public.is_admin()` exist | Aborts safely if target DB differs |
| **`marketing_set_updated_at()`** | `CREATE OR REPLACE FUNCTION` | Conditional `CREATE FUNCTION` only if absent + `REVOKE ALL FROM PUBLIC` | Prevents silent overwrite of existing functions |
| **Triggers** | `DROP TRIGGER IF EXISTS ... CREATE TRIGGER` | `pg_trigger` existence check → `CREATE TRIGGER` only if absent | Strictly additive; safe on re-run |
| **RLS Policies** | `DROP POLICY IF EXISTS ... CREATE POLICY` | `pg_policies` existence check → `CREATE POLICY` only if absent | Strictly additive; zero destructive drops |
| **`marketing_jobs`, `marketing_job_attempts`** | Not present | Added with locking, retries, dead-letter, failure class, idempotency | Supports Cloudflare Queues & Cron recovery |
| **`marketing_evidence_items`, `marketing_intelligence_links`** | Not present | Added central provenance ledger + cross-source correlation links | Traceable facts vs AI interpretation (Directive 014 §11) |
| **`marketing_campaign_snapshots`, `marketing_landing_page_snapshots`, `marketing_attribution_events`** | Not present | Added campaign/page metrics + non-duplicating attribution links | Connects campaigns to Avorria bookings without PII duplication |
| **`marketing_opportunities`** | Basic pipeline | Added 5 weighted scoring factors, `priority_band` generated column, `dedupe_key`, manufacturer fields, 14 statuses, outcome tracking | Full Directive 014 §5, §12, §15 support |
| **`marketing_automations`, `marketing_recommendations`** | Basic columns | Added `autonomy_level`, `feedback_label`, `action_taken`, `outcome_summary` | Supports Directive 014 §17–18 |

---

## 2. Security & Collision Verification

- **Table/Function/Index Collisions:** Verified via `pg_tables`, `pg_proc`, `pg_indexes` on `srwnksmwmnctpuntsdxf` — **0 existing `marketing_*` objects**.
- **RLS Coverage:** All **44** `marketing_*` tables enable RLS and create `"Admins only"` (`public.is_admin()`). Zero `anon` or non-admin `authenticated` access.
- **Existing Avorria Tables:** Zero `ALTER`, `DROP`, `TRUNCATE`, or `UPDATE` statements on any of the 70 existing tables.

---

## 3. GO / NO-GO Recommendation

**Recommendation: GO (Ready for Owner Approval to Apply)**  
The hardened migration `202612300001_marketing_intelligence_foundation.sql` is strictly additive, idempotent, non-destructive, and supports the full Master Build Directive, Directive 014 (Morgan Proactive Intelligence), and Database Foundation Hardening requirements.
