# PRODUCTION DEPLOYMENT RUNBOOK — AVORRIA MARKETING INTELLIGENCE

**Target Domain:** `marketing.avorria.com` (Cloudflare Workers)  
**Target Supabase Project:** `srwnksmwmnctpuntsdxf` (`Avorria Performance`, PostgreSQL `17.12`)  
**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**Expected SHA-256:** `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`

---

## 1. Pre-Approved Preparation vs. Owner-Gated Actions
- **Completed (Approved):** Phase 1 Next.js/Cloudflare application, owner auth, 44-table additive migration SQL, unit/API/PostgreSQL 17 functional tests, and GitHub release on `main`.
- **Requires Explicit Owner Approval:**
  1. Running `STAGING_POSTGRES_URL="postgres://..." node tests/pg17-concurrency.mjs` on a staging PostgreSQL 17 instance / Supabase branch.
  2. Applying `202612300001_marketing_intelligence_foundation.sql` to `srwnksmwmnctpuntsdxf`.
  3. Setting Cloudflare Worker secrets and deploying to `marketing.avorria.com`.
  4. Enabling `OPENAI_API_KEY` and scheduled automations.

## 2. Supabase Migration Procedure (After Owner Approval)
1. Verify `shasum -a 256 supabase/migrations/202612300001_marketing_intelligence_foundation.sql` = `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`.
2. Confirm Supabase backup/PITR is current and `0` `public.marketing_*` objects exist.
3. Apply migration once inside its `BEGIN; ... COMMIT;` transaction.
4. Verify `44` `marketing_*` base tables, `44` RLS-enabled tables, `10` `service_role`-only functions, and `control_records` untouched.

## 3. Cloudflare Deployment Procedure (After Migration + Secrets)
1. Configure Worker secrets (`wrangler secret put`):
   - `NEXT_PUBLIC_SITE_URL` (`https://marketing.avorria.com`)
   - `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `MARKETING_AUTH_SECRET` (`openssl rand -hex 32`)
   - `CRON_SECRET` (`openssl rand -hex 32`)
   - `OPENAI_API_KEY` (only when enabling Phase 5 Morgan)
2. Build & deploy: `pnpm run build:cloudflare && npx wrangler deploy`.
3. Smoke test: `GET /api/health` (`200 OK`), `GET /admin` (redirects to `/login`), owner sign-in on `/login`, `POST /api/cron/dispatch` (`401` without secret).

## 4. Object-Specific Rollback (No Broad `CASCADE`)
Verify zero external FKs reference `public.marketing_*`, then drop triggers, drop all 44 `marketing_*` tables in reverse dependency order without `CASCADE`, and drop all 10 `marketing_*` functions by signature.
