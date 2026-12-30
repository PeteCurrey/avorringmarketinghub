# DIRECTIVE 017 — POSTGRESQL 17 TEST EVIDENCE

**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**SHA-256 (verified twice via `shasum -a 256` & `openssl dgst -sha256`):** `51a845d58d3e08362f59ac9eb9cff4e210c88cb536039a1d4fd2d6f38a319627`  
**PostgreSQL Engine:** PostgreSQL 17 (`@electric-sql/pglite` `0.6.4`)

---

## 1. Test Commands & Observed Results

- `pnpm test -- --reporter=verbose`: **3/3 files, 8/8 tests passed (`20.63s`)**
  - `tests/budget.test.ts` (**2/2 passed**)
  - `tests/auth.test.ts` (**3/3 passed**)
  - `tests/staging-db.test.ts` (**3/3 passed**, `19.73s`):
    - Clean initial install (44 base tables, 44 RLS, 44 policies, 15+1 triggers, 8 functions).
    - Preflight failures: missing `service_role`, missing `control_records`, existing `marketing_settings`, existing `marketing_set_updated_at()`.
    - Second execution against installed schema fails cleanly.
    - Rollback after deliberate `1/0` leaves `0` `marketing_*` tables.
    - AI budget lifecycle: reserve → settle, duplicate settlement rejected, failed execution release, essential feature global daily cap enforcement, expired reservation rejected on normal settlement, and `marketing_reconcile_expired_ai_reservations(60)` reconciling `1` expired while preserving `1` ambiguous `api_succeeded = true` reservation.
    - Fenced job queue: atomic claiming (`FOR UPDATE SKIP LOCKED`), concurrent second worker gets `0` rows, stale/wrong-token worker rejected, expired lease recovery (`recovered_count = 1`), generation-2 claim fencing out generation-1 worker, and clean completion clearing `locked_until` and `worker_id`.
- `pnpm typecheck`: **0 errors**
- `pnpm lint`: **0 errors** (2 standard default-export warnings in `open-next.config.ts` and `postcss.config.mjs`)
- `npx next build`: **Passed** (16 routes)
