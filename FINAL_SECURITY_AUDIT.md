# FINAL SECURITY AUDIT — AVORRIA MARKETING INTELLIGENCE

**Migration SHA-256:** `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`  
**Audit Date:** 2026-12-30 (Directive 020 Certified)

---

## 1. Table-by-Table RLS & Administrator Access Model
- **44/44 `marketing_*` Tables Verified on PostgreSQL 17.4:**
  - `rowsecurity = true` on all 44 tables.
  - Policy `"Admins only"` (`PERMISSIVE`, `ALL`, `{public}`, `USING (is_admin())`, `WITH CHECK (is_admin())`) verified on all 44 tables.
  - Direct TCP `SELECT` tests across all 44 tables confirmed **`0` rows** for `anon` and non-admin `authenticated`, and `1` row in `marketing_settings` for `admin`.
- **Server-Side Mediation Model:** All `marketing.avorria.com` database access is intentionally mediated server-side via `service_role` strictly after `requireOwner()` / `currentOwner()` verifies the HMAC-SHA256 `avorria_marketing_owner` cookie against `public.control_records` (`collection = 'staff'`, `role = 'owner'`, `active = true`, `sessionVersion` match). All privileged owner actions are logged to `marketing_audit_logs`.

## 2. Privileged Functions (10/10 Verified)
- All 10 `marketing_*` functions (`marketing_set_updated_at`, `marketing_validate_job_transition`, `marketing_reserve_ai_budget`, `marketing_settle_ai_budget`, `marketing_mark_ai_api_success`, `marketing_recover_ai_reservation`, `marketing_reconcile_expired_ai_reservations`, `marketing_claim_next_job`, `marketing_complete_job`, `marketing_recover_expired_jobs`) are `SECURITY INVOKER` with `SET search_path = public`.
- `EXECUTE` is revoked from `PUBLIC`, `anon`, and `authenticated` and granted solely to `service_role`. Direct invocation as `anon` and `authenticated` on PostgreSQL 17.4 failed with `permission denied`.

## 3. Application Authorisation & Cross-Organisation Isolation
- Every `(hub)` route (`/admin`, `/ask`, `/intelligence`, `/competitors`, `/search`, `/social`, `/industry`, `/campaigns`, `/analytics`, `/opportunities`, `/settings`) enforces `requireOwner()`.
- `/api/cron/dispatch` enforces `Authorization: Bearer ${CRON_SECRET}` via `crypto.timingSafeEqual` (`tests/routes.test.ts`: 401 on missing/wrong secret, 503 fail-closed when unconfigured).
- Single-tenant owner-only architecture (`role === 'owner'`); non-owner staff and external users have zero access.
- **Security Exceptions:** None (0 P0/P1 security exceptions).
