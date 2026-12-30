# FINAL TEST EVIDENCE — AVORRIA MARKETING INTELLIGENCE

**Migration SHA-256:** `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`  
**Staging PostgreSQL Version:** `PostgreSQL 17.4 on x86_64-apple-darwin23.6.0, compiled by Apple clang version 15.0.0 (clang-1500.3.9.4), 64-bit`  
**Staging Configuration:** Disposable local TCP server (`127.0.0.1:54329`, `avorria_staging`, stopped and removed after certification)

---

## 1. Real Multi-Session PostgreSQL 17.4 TCP Concurrency Results
**Command:** `STAGING_POSTGRES_URL="postgres://postgres@127.0.0.1:54329/avorria_staging" node tests/pg17-concurrency.mjs`  
**Observed Output (All Passed):**
- `PASS [4.0]: Concurrent migration installation serialised (1 succeeded, 1 rejected by preflight).`
- `PASS [4.1/4.2]: 10 iterations of 3-session concurrent queue claiming, idempotency & fencing succeeded.`
- `PASS [4.2]: Transaction rollback left zero partial job/attempt rows.`
- `PASS [4.3]: 5 iterations of 3-session concurrent AI reservations, settlements & recoveries succeeded.`
- `PASS [5.1]: Verified 44/44 tables deny SELECT to anon and non-admin authenticated roles.`
- `PASS [5.3]: Verified anon and authenticated roles are denied EXECUTE on marketing_* functions.`

## 2. Automated Unit, API, Functional DB & Build Suite
- `pnpm typecheck` (`tsc --noEmit`): **Passed (0 errors)**
- `pnpm lint` (`eslint .`): **Passed (0 errors, 2 warnings in `open-next.config.ts` & `postcss.config.mjs`)**
- `pnpm test -- --reporter=verbose`: **4/4 files, 11/11 tests passed** (`budget.test.ts` 2/2, `auth.test.ts` 3/3, `routes.test.ts` 3/3, `staging-db.test.ts` 3/3)
- `npx next build`: **Passed** (Next.js `15.5.31`, 16 routes)

## 3. Real vs. Simulated Distinction
- **Verified against real PostgreSQL 17.4 TCP server:** Multi-session concurrency, `FOR UPDATE SKIP LOCKED`, advisory locks, RLS across all 44 tables, and `EXECUTE` denial on `marketing_*` functions.
- **Simulated / Test Doubles:** OpenAI API calls in `budget.test.ts` / `staging-db.test.ts` (external OpenAI integration remains disabled).
