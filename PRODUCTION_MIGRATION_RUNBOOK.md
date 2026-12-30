# PRODUCTION MIGRATION & DEPLOYMENT RUNBOOK — DIRECTIVE 015

**Target Supabase Project:** `srwnksmwmnctpuntsdxf`  
**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**Expected SHA-256:** `827c7fc26bad88be4bdb6abf6caa7dd886d3ff14ecb5aff22b269a0448a561fe`

---

## 1. Pre-Migration Checklist (Requires Explicit Owner Approval)
1. Verify migration file checksum matches `827c7fc26bad88be4bdb6abf6caa7dd886d3ff14ecb5aff22b269a0448a561fe`.
2. Confirm `srwnksmwmnctpuntsdxf` status is `ACTIVE_HEALTHY`.
3. Apply `202612300001_marketing_intelligence_foundation.sql` once via Supabase `apply_migration` or SQL Editor.
4. Post-migration verification:
   - Confirm 44 `marketing_*` tables exist with `rowsecurity = true`.
   - Confirm `control_records` (31 rows) and `intake_requests` (4 rows) are untouched.

## 2. Cloudflare Worker Deployment Checklist (After Migration Approval)
1. Set Worker secrets via `wrangler secret put`:
   - `NEXT_PUBLIC_SITE_URL` (`https://marketing.avorria.com`)
   - `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `MARKETING_AUTH_SECRET` (`openssl rand -hex 32`)
   - `CRON_SECRET` (`openssl rand -hex 32`)
   - `OPENAI_API_KEY` (when enabling Phase 5 Morgan)
2. Build & deploy: `pnpm run build:cloudflare && npx wrangler deploy`.
3. Verify `/api/health` returns `200 OK` and `/admin` redirects unauthenticated requests to `/login`.

## 3. Rollback Procedure
If an issue requires reverting the marketing schema:
- Drop only `public.marketing_*` tables (`DROP TABLE IF EXISTS public.marketing_<name> CASCADE;`) and `DROP FUNCTION IF EXISTS public.marketing_set_updated_at(); DROP FUNCTION IF EXISTS public.marketing_reserve_ai_budget(text, text, text, integer, integer, boolean);`.
- Zero existing Avorria Performance tables or records are affected.
