# AVORRIA MARKETING INTELLIGENCE — AUTHENTICATION & RLS REVIEW

**Application:** `marketing.avorria.com`  
**Database:** Supabase `srwnksmwmnctpuntsdxf`  
**Reference Implementation Inspected:** `avorriaperformance/src/lib/control/staff.ts`, `avorriaperformance/src/lib/auth.ts`, `avorriaperformance/src/lib/control/permissions.ts`, `supabase` `public.is_admin()`

---

## 1. Inspection of Existing Owner Authentication (`avorriaperformance`)

Direct inspection of `src/lib/control/staff.ts` and `src/lib/auth.ts` confirms the following exact behaviour:

1. **Identity Store:** Staff accounts live in `public.control_records` (`collection = 'staff'`). Currently, `staff-first-owner` (`Peter Currey`, `role: "owner"`, `active: true`) and `dacd3255-9fda-48dc-b953-84e0be9bd9ef` (`Test Engineer`, `role: "technician"`, `active: true`) exist in production.
2. **Password Verification (`verifyPassword` in `src/lib/auth.ts`):**
   - Passwords are stored as `${salt}:${derivedHex}` using `crypto.scryptSync(password, salt, 64)` with a 16-byte random salt.
   - Verification derives the 64-byte key and compares via `crypto.timingSafeEqual`.
   - `checkSignIn` runs `verifyPassword(password, DUMMY_HASH)` when an account is missing or inactive, preventing timing-based email enumeration.
   - Failed logins increment `failedLogins`; 5 consecutive failures lock the account for 15 minutes (`lockedUntil`).
3. **Cookie Signing & Verification (`staff.ts`):**
   - Payload `{ id, v: sessionVersion, exp }` is base64url-encoded and signed with HMAC-SHA256 (`crypto.createHmac("sha256", sessionSecret()).update("staff:" + body).digest("base64url")`).
   - Signature verification uses `crypto.timingSafeEqual(sha(signature), sha(expectedSig))`.
4. **Session Expiry:** `HOURS = 12` (12 hours from sign-in), checked via `Date.now() < parsed.exp`.
5. **Owner Role & Active Account Validation:**
   - `currentStaff()` queries `control_records` by `session.id` on **every request** and checks `row.data.active === true` and `row.data.sessionVersion === session.v`.
   - Deactivating an account or incrementing `sessionVersion` (e.g. password change) invalidates all active sessions immediately.
6. **Logout:** `endSession()` deletes the session cookie.

---

## 2. Independent Scoping for `marketing.avorria.com`

To isolate `marketing.avorria.com` from `avorriaperformance` while reusing the same owner identity:

| Aspect | `avorriaperformance` | `marketing.avorria.com` |
| :--- | :--- | :--- |
| **Cookie Name** | `avorria_staff` | `avorria_marketing_owner` (host-only on `marketing.avorria.com`, never wildcard `.avorria.com`) |
| **Signing Secret** | `AVORRIA_AUTH_SECRET` | Dedicated `MARKETING_AUTH_SECRET` (never shared across apps) |
| **Allowed Roles** | `owner`, `manager`, `technician` | **Strictly `role === "owner"` AND `active === true`** |
| **Cookie Flags** | `httpOnly: true`, `sameSite: "lax"`, `secure: !isDemoMode()` | `httpOnly: true`, `sameSite: "lax"`, `secure: true` in hosted environments, `path: "/"` |
| **Rate Limiting** | 10 attempts / 5 min per IP + 5 failed logins / 15 min lockout | Same per-IP rate limit + shared `failedLogins` / `lockedUntil` protection on `control_records` |

---

## 3. PostgreSQL RLS Validation (`public.is_admin()`)

Direct query of `pg_proc` on `srwnksmwmnctpuntsdxf` returned the exact definition of `public.is_admin()`:

```sql
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$function$
```

### Findings
1. **How the database determines the authenticated owner:** `public.is_admin()` checks `auth.uid()` (derived from a **Supabase Auth JWT**) against `public.profiles` where `role = 'admin'`.
2. **Does it depend on Supabase Auth JWT claims?** **Yes.** Without a valid Supabase Auth JWT, `auth.uid()` is `NULL`.
3. **Can it recognise the existing custom Avorria cookie (`avorria_staff` / `avorria_marketing_owner`)?** **No.** Custom Next.js HTTP-only cookies are never passed to PostgreSQL RLS. Furthermore, `public.profiles` currently has `0` rows.
4. **Would any proposed policy inadvertently deny legitimate server operations?** If server routes attempted to use the `anon` key with a custom cookie, RLS would deny all queries. Therefore, **all `marketing.avorria.com` database operations MUST execute server-side using `SUPABASE_SERVICE_ROLE_KEY`**, strictly **after** `requireOwner()` verifies the `avorria_marketing_owner` cookie and `control_records` (`collection = 'staff'`, `role === 'owner'`, `active === true`, `sessionVersion` match).
5. **Would any proposed policy permit unauthorised access?** **No.** Because RLS is enabled on all 36 `marketing_*` tables and the only policy is `for all using (public.is_admin()) with check (public.is_admin())`, `anon` and non-admin `authenticated` clients have **zero access** via the Supabase Data API.
6. **Secret Isolation:** `SUPABASE_SERVICE_ROLE_KEY`, `MARKETING_AUTH_SECRET`, `OPENAI_API_KEY`, `CRON_SECRET`, and all third-party provider credentials reside exclusively in Cloudflare Worker secrets / server environment variables and are never imported in client components.

---

## 4. Authentication & RLS Data-Flow Diagram

```text
Browser (marketing.avorria.com)
  │
  ├─► POST /login (email + password)
  │     │
  │     ▼ (Server Action / Route Handler)
  │     1. Rate-limit check by client IP
  │     2. Server-side Supabase (service_role) -> SELECT control_records WHERE collection='staff'
  │     3. Verify active === true AND role === 'owner' AND scrypt(password) === passwordHash
  │     4. Sign `avorria_marketing_owner` cookie with HMAC-SHA256(MARKETING_AUTH_SECRET)
  │     5. Set HttpOnly, SameSite=Lax, Secure cookie (12h TTL)
  │
  └─► Request to any protected route (/admin, /ask, /competitors, /api/*)
        │
        ▼ (Server Component / Server Action / Route Handler)
        1. `requireOwner()` reads `avorria_marketing_owner` cookie
        2. Verify HMAC-SHA256 signature with MARKETING_AUTH_SECRET & check exp
        3. Server-side Supabase (service_role) -> fetch staff row by id
        4. Confirm active === true AND role === 'owner' AND sessionVersion === token.v
           ├─► FAIL -> Clear cookie, redirect('/login') or HTTP 401
           └─► PASS -> Execute privileged `service_role` query on `marketing_*` / read-only Avorria tables
                       (Browser NEVER holds service_role key; anon key has 0 access via RLS)
```
