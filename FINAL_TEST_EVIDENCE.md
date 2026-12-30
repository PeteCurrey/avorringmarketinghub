# FINAL TEST EVIDENCE — AVORRIA MARKETING INTELLIGENCE

**Migration SHA-256:** `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`  
**Test Environment:** Node `v26.13.1`, Vitest `3.2.7`, PostgreSQL 17 (`@electric-sql/pglite` `0.6.4`), Next.js `15.5.31`

---

## 1. Executed Test & Build Results

- `pnpm typecheck` (`tsc --noEmit`): **Passed (0 errors)**
- `pnpm lint` (`eslint .`): **Passed (0 errors, 2 warnings in `open-next.config.ts` & `postcss.config.mjs`)**
- `pnpm test -- --reporter=verbose`: **4/4 files, 11/11 tests passed**
  - `tests/budget.test.ts` (**2/2 passed**): Model cost estimation; daily/monthly/workflow cap suspension.
  - `tests/auth.test.ts` (**3/3 passed**): `scrypt` password verification; HMAC token signing, tampering & expiry rejection; IP rate limiting.
  - `tests/routes.test.ts` (**3/3 passed**): `/api/health` minimal payload; `/api/cron/dispatch` `401` on missing/wrong `CRON_SECRET`; `503` fail-closed when unconfigured.
  - `tests/staging-db.test.ts` (**3/3 passed**):
    - Retryable failure → `queued` → `scheduled_for` respected → attempt 2 claimed → `succeeded`, plus permanent `dead_letter`.
    - `executeWithAiBudget()` normal lifecycle, `marketing_mark_ai_api_success()`, expired reservation `recoverAiReservation()`, duplicate recovery rejection, and unknown-outcome preservation.
    - `NULL` and invalid inputs rejected on `marketing_complete_job()` without mutating rows, plus `recoverExpiredJobs()`.
- `npx next build`: **Passed** (16 routes compiled cleanly).

## 2. Unexecuted Test (Documented Exception)
- `tests/pg17-concurrency.mjs` (independent TCP multi-session PostgreSQL 17 concurrency): **Not yet executed locally** due to absence of local `postgresql@17` server or `Docker`/`OrbStack`. Must be executed against `STAGING_POSTGRES_URL` before production migration approval.
