# DIRECTIVE 016 — SECURITY REVIEW

**Migration SHA-256:** `7c4c838720eda6205d79fe5340361e29189dfc92fd7f2c6a55b32ccfc26b1cb1`

---

## 1. Function Privilege Matrix

| Function | Signature | Return | Mode | `search_path` | `PUBLIC` / `anon` / `authenticated` | `service_role` |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `public.marketing_set_updated_at` | `()` | `trigger` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_validate_job_transition` | `()` | `trigger` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |
| `public.marketing_reserve_ai_budget` | `(text, text, text, integer, integer, boolean)` | `table(...)` | `SECURITY INVOKER` | `public` | `REVOKED` | `EXECUTE` |

## 2. Trigger & Policy Verification Evidence

Verified inside the migration's Section 15 `DO $$` block (and in PostgreSQL 17 staging):
- **44/44** `marketing_*` tables have `rowsecurity = true` and policy `"Admins only"` (`PERMISSIVE`, `ALL`, `USING (is_admin())`, `WITH CHECK (is_admin())`).
- **15/15** `trg_marketing_*_updated_at` triggers verified as `BEFORE` (`tgtype & 2 = 2`), `UPDATE` (`tgtype & 16 = 16`), `FOR EACH ROW` (`tgtype & 1 = 1`), `tgenabled = 'O'`, `tgqual IS NULL`.
- **1/1** `trg_marketing_jobs_state_transition` trigger enforces valid job state transitions (`pending → queued/running/cancelled`, `running → succeeded/failed/dead_letter/queued/cancelled`, `dead_letter → queued/cancelled`).

## 3. Remaining Limitations & Production Impact

- **Production Impact:** `0` existing Avorria tables modified; `0` operational records touched.
- **Limitation:** Background job workers (Phase 2–7) and OpenAI Responses API execution (Phase 5) remain disabled until migration approval and Cloudflare Worker secret configuration.
