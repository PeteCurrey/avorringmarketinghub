# DIRECTIVE 018 — CONCURRENCY TEST EVIDENCE

**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**SHA-256:** `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`

---

## 1. Functional PostgreSQL 17 Tests (`@electric-sql/pglite` 0.6.4 — Executed & Passed)
- `pnpm test -- --reporter=verbose`: **3/3 files, 8/8 tests passed (`6.87s`)**
  - End-to-end retryable failure → `queued` → `scheduled_for` respected → attempt 2 claimed by Worker 2 → `succeeded`, plus permanent `dead_letter`.
  - Normal `executeWithAiBudget()`, `marketing_mark_ai_api_success()`, expired reservation recovery via `recoverAiReservation()`, duplicate recovery rejection, and unknown-outcome preservation.
  - `NULL` and invalid input rejections on `marketing_complete_job()` without mutating job or attempt rows.

## 2. Genuine Multi-Session PostgreSQL 17 Concurrency (`tests/pg17-concurrency.mjs`)
- **Status:** **NOT YET EXECUTED (Local Environment Limitation)**
- **Reason:** Neither `postgresql@17` (`psql`/`postgres`/`pg_ctl`) nor a container runtime (`Docker`/`OrbStack`) is installed on this host, and production database execution is prohibited.
- **Harness Ready:** [tests/pg17-concurrency.mjs](file:///Users/petercurrey/Desktop/Projects/Avorria%20Marketing%20Hub/tests/pg17-concurrency.mjs) uses independent `pg.Client` TCP sessions (`Promise.all`) to test concurrent migration installation, concurrent job claiming, and concurrent AI budget reservations against `STAGING_POSTGRES_URL`.
- **Gate Impact:** Per Directive 018 §6 & §13, **Production Supabase migration remains `NO-GO`** until `STAGING_POSTGRES_URL=... node tests/pg17-concurrency.mjs` is executed against a real multi-session PostgreSQL 17 staging database or Supabase branch.
