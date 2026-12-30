import crypto from "crypto";

export type JobStatus =
  | "pending"
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "dead_letter"
  | "cancelled";

export type FailureClass = "transient" | "rate_limit" | "auth" | "permanent" | "budget_cap";

export interface MarketingJob {
  id: string;
  automation_id: string | null;
  job_type: string;
  status: JobStatus;
  priority: number;
  scheduled_for: string;
  locked_until: string | null;
  lock_token: string | null;
  attempt_count: number;
  max_attempts: number;
  idempotency_key: string | null;
  payload: Record<string, unknown>;
}

const BACKOFF_MINUTES = [5, 15, 60, 240];

/**
 * Computes exponential retry delay in milliseconds.
 * Permanent and auth failures do not retry.
 */
export function computeRetryDelayMs(attemptNumber: number, failureClass: FailureClass): number | null {
  if (failureClass === "permanent" || failureClass === "auth") {
    return null;
  }
  const idx = Math.min(Math.max(0, attemptNumber - 1), BACKOFF_MINUTES.length - 1);
  const multiplier = failureClass === "rate_limit" ? 2 : 1;
  return BACKOFF_MINUTES[idx] * 60_000 * multiplier;
}

/**
 * Determines the next status after a job failure.
 */
export function nextStatusAfterFailure(
  attemptCount: number,
  maxAttempts: number,
  failureClass: FailureClass
): JobStatus {
  if (failureClass === "permanent" || failureClass === "auth" || attemptCount >= maxAttempts) {
    return "dead_letter";
  }
  return "failed";
}

export function generateLockToken(): string {
  return crypto.randomUUID();
}

export function computeLockExpiryIso(leaseSeconds = 300, now = new Date()): string {
  return new Date(now.getTime() + leaseSeconds * 1000).toISOString();
}
