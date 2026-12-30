# DIRECTIVE 018 — FINAL QUEUE CORRECTIONS

**Migration File:** `supabase/migrations/202612300001_marketing_intelligence_foundation.sql`  
**SHA-256:** `450489aaaf3f463667ff1a4403f1ea0e78b1fb0ec49095d5df871911f6cb5b43`

---

## 1. What Was Wrong
1. **Retry Defect:** `marketing_complete_job()` transitioned retryable failures to `status = 'failed'`, while `marketing_claim_next_job()` only claimed `status IN ('pending', 'queued')`, leaving failed jobs permanently unclaimable.
2. **NULL Validation Gap:** `IF p_outcome NOT IN ('succeeded', 'failed')` evaluated to `NULL` when `p_outcome IS NULL`, falling through into failure handling. Other inputs (`p_job_id`, `p_worker_id`, `p_lock_token`, `p_execution_generation`, `p_retry_delay_seconds`, `p_failure_class`, `p_error_message`, `p_result`) lacked explicit `IS NULL` / bounds checks.

## 2. What Was Changed
- **`marketing_complete_job()` (`202612300001_marketing_intelligence_foundation.sql`):**
  - Retryable failures (`transient`, `rate_limit`, `budget_cap` below `max_attempts`) now transition to `status = 'queued'`, clear `locked_until`, `lock_token`, and `worker_id`, set `scheduled_for = now() + make_interval(secs => p_retry_delay_seconds)`, and record `status = 'failed'` on the current `marketing_job_attempts` row.
  - Permanent failures (`permanent`, `auth`) and exhausted retries (`attempt_count >= max_attempts`) transition to `dead_letter` with `finished_at = now()`.
  - Added explicit `IS NULL` and bounds checks for all 9 parameters before any state change.
- **Application Queue (`src/lib/jobs/queue.ts`):**
  - Updated `nextStatusAfterFailure()` to return `'queued'` and added typed RPC wrappers `claimNextJob()`, `completeJob()`, and `recoverExpiredJobs()`.
