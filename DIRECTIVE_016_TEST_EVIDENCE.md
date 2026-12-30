# DIRECTIVE 016 — TEST EVIDENCE

**Migration SHA-256:** `7c4c838720eda6205d79fe5340361e29189dfc92fd7f2c6a55b32ccfc26b1cb1`

---

## 1. Command Results

- `pnpm typecheck` (`tsc --noEmit`): **0 errors**
- `pnpm lint` (`eslint .`): **0 errors** (2 warnings on `open-next.config.ts` and `postcss.config.mjs` default exports)
- `pnpm test -- --reporter=verbose`: **3/3 files, 8/8 tests passed (10.00s)**
- `npx next build`: **Passed** (Next.js `15.5.31`, 16 routes)

## 2. PostgreSQL 17 Staging Test Matrix (`tests/staging-db.test.ts` — 14 Scenarios)

| # | Scenario Tested Against Exact Migration File | Result |
| :-: | :--- | :---: |
| 1 | Clean initial installation with 0 marketing tables (44 base tables created) | PASS |
| 2 | Rejection of partial pre-existing marketing schema | PASS |
| 3 | Rejection of all 44 pre-existing tables on re-run | PASS |
| 4 | Rejection of incompatible pre-existing `marketing_*` function | PASS |
| 5 | Rejection of incompatible pre-existing `trg_marketing_*` trigger | PASS |
| 6 | Function `EXECUTE` denied to `anon`, permitted to `service_role` | PASS |
| 7 | UTC day boundary accuracy (`now() AT TIME ZONE 'utc'`) | PASS |
| 8 | Rejection of `NULL` `p_is_essential`, negative cap, blank `provider_key` | PASS |
| 9 | Atomic AI budget reservation under advisory lock | PASS |
| 10 | Per-workflow daily budget enforcement | PASS |
| 11 | Composite `(competitor_id, domain_id)` ownership FK on `marketing_competitor_changes` | PASS |
| 12 | Non-negative snapshot metric rejection (`sessions = -1` rejected) | PASS |
| 13 | Single running attempt per job + valid state transition enforcement | PASS |
| 14 | Full transaction rollback after deliberate division-by-zero failure (`0` tables left) | PASS |
