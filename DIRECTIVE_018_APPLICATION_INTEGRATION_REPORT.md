# DIRECTIVE 018 — APPLICATION INTEGRATION REPORT

**Files Modified:**
- `src/lib/jobs/queue.ts` — `claimNextJob()`, `completeJob()`, `recoverExpiredJobs()`, `nextStatusAfterFailure()` (`'queued'`)
- `src/lib/ai/budget.ts` — `reserveAiBudget()`, `markAiApiSuccess()`, `settleAiBudget()`, `recoverAiReservation()`, `executeWithAiBudget()`
- `tests/staging-db.test.ts` — Integration tests wiring `claimNextJob`, `completeJob`, `recoverExpiredJobs`, `executeWithAiBudget`, and `recoverAiReservation` to PostgreSQL 17 via `RpcClient`.

**Verification:**
- `pnpm typecheck` (`tsc --noEmit`): **0 errors**
- `pnpm lint` (`eslint .`): **0 errors**
- `pnpm test -- --reporter=verbose`: **8/8 tests passed**
- External OpenAI API remains **disabled**; controlled test doubles used for provider calls.
