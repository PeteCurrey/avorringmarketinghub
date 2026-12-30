import crypto from "crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type JobStatus =
  | "pending"
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "dead_letter"
  | "cancelled";

export type FailureClass = "transient" | "rate_limit" | "auth" | "permanent" | "budget_cap";

export interface ClaimedJob {
  job_id: string;
  job_type: string;
  execution_generation: number;
  attempt_number: number;
  lock_token: string;
  payload: Record<string, unknown>;
}

export interface JobCompletionResult {
  accepted: boolean;
  new_status: string | null;
  reason: string;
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
 * Retryable failures return to 'queued' so marketing_claim_next_job can pick them up.
 */
export function nextStatusAfterFailure(
  attemptCount: number,
  maxAttempts: number,
  failureClass: FailureClass
): JobStatus {
  if (failureClass === "permanent" || failureClass === "auth" || attemptCount >= maxAttempts) {
    return "dead_letter";
  }
  return "queued";
}

export function generateLockToken(): string {
  return crypto.randomUUID();
}

export function computeLockExpiryIso(leaseSeconds = 300, now = new Date()): string {
  return new Date(now.getTime() + leaseSeconds * 1000).toISOString();
}

export interface RpcClient {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export async function claimNextJob(
  workerId: string,
  leaseSeconds = 300,
  client: RpcClient = createSupabaseAdminClient()
): Promise<ClaimedJob | null> {
  const { data, error } = await client.rpc("marketing_claim_next_job", {
    p_worker_id: workerId,
    p_lease_seconds: leaseSeconds,
  });
  if (error) {
    throw new Error(`Failed to claim job: ${error.message}`);
  }
  const rows = (data as ClaimedJob[] | null) ?? [];
  return rows[0] ?? null;
}

export async function completeJob(
  params: {
    jobId: string;
    workerId: string;
    lockToken: string;
    executionGeneration: number;
    outcome: "succeeded" | "failed";
    failureClass?: FailureClass;
    errorMessage?: string;
    result?: Record<string, unknown> | unknown[];
    retryDelaySeconds?: number;
  },
  client: RpcClient = createSupabaseAdminClient()
): Promise<JobCompletionResult> {
  const { data, error } = await client.rpc("marketing_complete_job", {
    p_job_id: params.jobId,
    p_worker_id: params.workerId,
    p_lock_token: params.lockToken,
    p_execution_generation: params.executionGeneration,
    p_outcome: params.outcome,
    p_failure_class: params.failureClass ?? null,
    p_error_message: params.errorMessage ?? null,
    p_result: params.result ?? null,
    p_retry_delay_seconds: params.retryDelaySeconds ?? 300,
  });
  if (error) {
    throw new Error(`Failed to complete job ${params.jobId}: ${error.message}`);
  }
  const rows = (data as JobCompletionResult[] | null) ?? [];
  if (!rows[0]) {
    throw new Error(`marketing_complete_job returned no rows for job ${params.jobId}`);
  }
  return rows[0];
}

export async function recoverExpiredJobs(
  client: RpcClient = createSupabaseAdminClient()
): Promise<{ recovered_count: number; dead_lettered_count: number }> {
  const { data, error } = await client.rpc("marketing_recover_expired_jobs");
  if (error) {
    throw new Error(`Failed to recover expired jobs: ${error.message}`);
  }
  const rows = (data as Array<{ recovered_count: number; dead_lettered_count: number }> | null) ?? [];
  return rows[0] ?? { recovered_count: 0, dead_lettered_count: 0 };
}
