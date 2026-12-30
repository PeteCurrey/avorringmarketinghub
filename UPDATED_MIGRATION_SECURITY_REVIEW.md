# UPDATED MIGRATION SECURITY REVIEW — DIRECTIVE 015

**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**SHA-256:** `827c7fc26bad88be4bdb6abf6caa7dd886d3ff14ecb5aff22b269a0448a561fe`  
**Target:** `srwnksmwmnctpuntsdxf` (PostgreSQL `17.12.0.012`)

---

## 1. RLS Policy & Trigger Verification

Every `public.marketing_*` table (44/44) enforces:
- `ENABLE ROW LEVEL SECURITY`
- Policy `"Admins only"`:
  - **Command:** `ALL`
  - **Permissive:** `PERMISSIVE`
  - **Roles:** `{public}`
  - **`USING` expression:** `public.is_admin()` (`is_admin()`)
  - **`WITH CHECK` expression:** `public.is_admin()` (`is_admin()`)
- If `"Admins only"` already exists with any differing `cmd`, `permissive`, `roles`, `qual`, or `with_check`, the migration raises an exception and aborts.
- Every `updated_at` trigger (`trg_marketing_*_updated_at`) is `BEFORE UPDATE FOR EACH ROW EXECUTE FUNCTION public.marketing_set_updated_at()`. Existing triggers with different definitions raise an exception.

## 2. Function Privilege Audit

| Function | Security Mode | `search_path` | Public Execution | Purpose |
| :--- | :---: | :---: | :---: | :--- |
| `public.marketing_set_updated_at()` | `SECURITY INVOKER` | `public` | `REVOKED` | Sets `new.updated_at = now()` |
| `public.marketing_reserve_ai_budget(...)` | `SECURITY INVOKER` | `public` | `REVOKED` | Atomic advisory-locked AI budget reservation |

## 3. Application Boundary & Session Security

- **Owner Cookie:** `avorria_marketing_owner` (host-only, `HttpOnly`, `SameSite=Lax`, `Secure` in production, 12h TTL), signed with dedicated `MARKETING_AUTH_SECRET`.
- **Live Verification:** `currentOwner()` / `requireOwner()` queries `public.control_records` (`collection = 'staff'`) on every request and verifies `role === 'owner'`, `active === true`, and `sessionVersion === token.v`.
- **Service-Role Boundary:** `createSupabaseAdminClient()` is strictly server-only; zero `"use client"` imports.
- **Cron Boundary:** `/api/cron/dispatch` requires `Authorization: Bearer ${CRON_SECRET}` checked via `crypto.timingSafeEqual`.
