# JOB QUEUE RELIABILITY REPORT — DIRECTIVE 015

**Implementation:** `src/lib/jobs/queue.ts`, `supabase/migrations/202612300001_marketing_intelligence_foundation.sql` (`marketing_jobs`, `marketing_job_attempts`)  
**Test Evidence:** `tests/staging-db.test.ts` (PostgreSQL 17)

---

## 1. Reliability Guarantees Verified

- **Atomic Job Claiming:** `UPDATE ... WHERE id = (... FOR UPDATE SKIP LOCKED) RETURNING id, job_type` guarantees at most one worker claims any pending/queued job. Verified in staging: Worker B receives `0` rows while Worker A holds the lease.
- **Lock Consistency & Crash Recovery:** `chk_marketing_jobs_running_lock` enforces `locked_until IS NOT NULL AND lock_token IS NOT NULL` whenever `status = 'running'`. Stale locks (`locked_until < now()`) are recovered to `queued` with cleared lock fields.
- **Duplicate Delivery Protection:** `idempotency_key text UNIQUE` rejects duplicate job enqueues.
- **Retry Backoff & Dead-Letter:** `computeRetryDelayMs()` applies `5m → 15m → 60m → 240m` (2× for `rate_limit`, `null` for `permanent`/`auth`). `nextStatusAfterFailure()` transitions to `dead_letter` when `attemptCount >= maxAttempts` or failure is `permanent`/`auth`.
- **Attempt Audit History:** `marketing_job_attempts` enforces `UNIQUE (job_id, attempt_number)` and `attempt_number >= 1`.
- **Manual Replay:** Dead-lettered or failed jobs can be reset to `queued` with `attempt_count = 0` and cleared lock fields via owner-verified server action.
