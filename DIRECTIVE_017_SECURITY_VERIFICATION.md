# DIRECTIVE 017 — SECURITY VERIFICATION

**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**SHA-256:** `51a845d58d3e08362f59ac9eb9cff4e210c88cb536039a1d4fd2d6f38a319627`

---

## 1. Function Privilege Matrix (Verified in Post-Check & Staging)

| Function | Mode | `search_path` | `PUBLIC` / `anon` / `authenticated` | `service_role` |
| :--- | :---: | :---: | :---: | :---: |
| `public.marketing_set_updated_at()` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_validate_job_transition()` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_reserve_ai_budget(...)` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_settle_ai_budget(...)` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_reconcile_expired_ai_reservations(integer)` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_claim_next_job(text, integer)` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_complete_job(...)` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_recover_expired_jobs()` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |

## 2. RLS & Trigger Verification

- **44/44** `marketing_*` tables: `rowsecurity = true`, `"Admins only"` policy (`ALL`, `PERMISSIVE`, `{public}`, `USING (is_admin())`, `WITH CHECK (is_admin())`).
- **15/15** `trg_marketing_*_updated_at` triggers verified by `tgfoid = 'public.marketing_set_updated_at()'::regprocedure`, `BEFORE UPDATE FOR EACH ROW`, `tgenabled = 'O'`, `tgqual IS NULL`.
- **1/1** `trg_marketing_jobs_state_transition` verified by `tgfoid = 'public.marketing_validate_job_transition()'::regprocedure`.
- **SQL Escaping:** All `LIKE 'marketing\_%' ESCAPE '\'` and `LIKE 'trg\_marketing\_%' ESCAPE '\'` patterns verified in PostgreSQL 17.
