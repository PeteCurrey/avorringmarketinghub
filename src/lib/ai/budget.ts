import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { RpcClient } from "@/lib/jobs/queue";

export interface AiBudgetConfig {
  aiModel: string;
  aiReasoningLevel: "low" | "medium" | "high";
  dailyCapPence: number;
  monthlyCapPence: number;
  perWorkflowCapPence?: Record<string, number>;
}

export interface AiSpendSnapshot {
  dailySpendPence: number;
  monthlySpendPence: number;
  workflowDailySpendPence: number;
}

export interface BudgetCheckResult {
  allowed: boolean;
  reason?: string;
  suspendNonEssential: boolean;
}

const MODEL_PRICING_PENCE_PER_1M: Record<string, { input: number; output: number }> = {
  "gpt-4.1": { input: 160, output: 640 },
  "gpt-4.1-mini": { input: 32, output: 128 },
  "o4-mini": { input: 88, output: 352 },
};

export function estimateCostPence(model: string, inputTokens: number, outputTokens: number): number {
  const pricing = MODEL_PRICING_PENCE_PER_1M[model] ?? MODEL_PRICING_PENCE_PER_1M["gpt-4.1"];
  const raw = (inputTokens / 1_000_000) * pricing.input + (outputTokens / 1_000_000) * pricing.output;
  return Math.max(0, Math.ceil(raw));
}

export function checkAiBudget(
  config: AiBudgetConfig,
  spend: AiSpendSnapshot,
  workflowKey: string,
  isEssential = false
): BudgetCheckResult {
  if (spend.monthlySpendPence >= config.monthlyCapPence) {
    return {
      allowed: false,
      suspendNonEssential: true,
      reason: `Monthly AI spend cap (£${(config.monthlyCapPence / 100).toFixed(2)}) reached.`,
    };
  }

  if (spend.dailySpendPence >= config.dailyCapPence) {
    return {
      allowed: false,
      suspendNonEssential: true,
      reason: `Daily AI spend cap (£${(config.dailyCapPence / 100).toFixed(2)}) reached.`,
    };
  }

  const workflowCap = config.perWorkflowCapPence?.[workflowKey];
  if (!isEssential && typeof workflowCap === "number" && spend.workflowDailySpendPence >= workflowCap) {
    return {
      allowed: false,
      suspendNonEssential: true,
      reason: `Workflow budget cap for "${workflowKey}" (£${(workflowCap / 100).toFixed(2)}) reached.`,
    };
  }

  return { allowed: true, suspendNonEssential: false };
}

export interface ReservationResponse {
  allowed: boolean;
  reservation_id: string | null;
  expires_at: string | null;
  reason: string;
}

export async function reserveAiBudget(
  params: {
    providerKey: string;
    featureArea: string;
    modelName: string;
    estimatedCostPence: number;
    workflowDailyCapPence?: number | null;
    isEssential?: boolean;
  },
  client: RpcClient = createSupabaseAdminClient()
): Promise<ReservationResponse> {
  const { data, error } = await client.rpc("marketing_reserve_ai_budget", {
    p_provider_key: params.providerKey,
    p_feature_area: params.featureArea,
    p_model_name: params.modelName,
    p_estimated_cost_pence: params.estimatedCostPence,
    p_workflow_daily_cap_pence: params.workflowDailyCapPence ?? null,
    p_is_essential: params.isEssential ?? false,
  });
  if (error) throw new Error(`AI budget reservation failed: ${error.message}`);
  const rows = (data as ReservationResponse[] | null) ?? [];
  if (!rows[0]) throw new Error("marketing_reserve_ai_budget returned no rows.");
  return rows[0];
}

export async function markAiApiSuccess(
  params: {
    reservationId: string;
    actualCostPence?: number;
    inputTokens?: number;
    outputTokens?: number;
    diagnostics?: Record<string, unknown>;
  },
  client: RpcClient = createSupabaseAdminClient()
): Promise<{ marked: boolean; reason: string }> {
  const { data, error } = await client.rpc("marketing_mark_ai_api_success", {
    p_reservation_id: params.reservationId,
    p_actual_cost_pence: params.actualCostPence ?? null,
    p_input_tokens: params.inputTokens ?? null,
    p_output_tokens: params.outputTokens ?? null,
    p_diagnostics: params.diagnostics ?? {},
  });
  if (error) throw new Error(`Failed to mark AI API success for ${params.reservationId}: ${error.message}`);
  const rows = (data as Array<{ marked: boolean; reason: string }> | null) ?? [];
  return rows[0] ?? { marked: false, reason: "No response row" };
}

export async function settleAiBudget(
  params: {
    reservationId: string;
    actualCostPence: number;
    inputTokens: number;
    outputTokens: number;
    outcome: "settled" | "failed";
  },
  client: RpcClient = createSupabaseAdminClient()
): Promise<{ settled: boolean; reason: string }> {
  const { data, error } = await client.rpc("marketing_settle_ai_budget", {
    p_reservation_id: params.reservationId,
    p_actual_cost_pence: params.actualCostPence,
    p_input_tokens: params.inputTokens,
    p_output_tokens: params.outputTokens,
    p_outcome: params.outcome,
  });
  if (error) throw new Error(`AI budget settlement failed for ${params.reservationId}: ${error.message}`);
  const rows = (data as Array<{ settled: boolean; reason: string }> | null) ?? [];
  return rows[0] ?? { settled: false, reason: "No response row" };
}

export async function recoverAiReservation(
  params: {
    reservationId: string;
    actualCostPence: number;
    inputTokens: number;
    outputTokens: number;
    recoveryReason: string;
  },
  client: RpcClient = createSupabaseAdminClient()
): Promise<{ recovered: boolean; reason: string }> {
  const { data, error } = await client.rpc("marketing_recover_ai_reservation", {
    p_reservation_id: params.reservationId,
    p_actual_cost_pence: params.actualCostPence,
    p_input_tokens: params.inputTokens,
    p_output_tokens: params.outputTokens,
    p_recovery_reason: params.recoveryReason,
  });
  if (error) throw new Error(`AI reservation recovery failed for ${params.reservationId}: ${error.message}`);
  const rows = (data as Array<{ recovered: boolean; reason: string }> | null) ?? [];
  return rows[0] ?? { recovered: false, reason: "No response row" };
}

/**
 * Controlled AI execution wrapper:
 * 1. Atomically reserves budget before calling the external provider.
 * 2. Records verified api_succeeded marker immediately upon provider response.
 * 3. Settles actual usage (or releases on confirmed provider failure).
 */
export async function executeWithAiBudget<T>(
  params: {
    providerKey: string;
    featureArea: string;
    modelName: string;
    estimatedCostPence: number;
    workflowDailyCapPence?: number | null;
    isEssential?: boolean;
  },
  callProvider: () => Promise<{ result: T; inputTokens: number; outputTokens: number; responseId?: string }>,
  client: RpcClient = createSupabaseAdminClient()
): Promise<{ reservationId: string; result: T }> {
  const reservation = await reserveAiBudget(params, client);
  if (!reservation.allowed || !reservation.reservation_id) {
    throw new Error(reservation.reason);
  }

  let providerOutput: { result: T; inputTokens: number; outputTokens: number; responseId?: string };
  try {
    providerOutput = await callProvider();
  } catch (err) {
    await settleAiBudget(
      {
        reservationId: reservation.reservation_id,
        actualCostPence: 0,
        inputTokens: 0,
        outputTokens: 0,
        outcome: "failed",
      },
      client
    ).catch(() => {});
    throw err;
  }

  const actualCostPence = estimateCostPence(params.modelName, providerOutput.inputTokens, providerOutput.outputTokens);

  await markAiApiSuccess(
    {
      reservationId: reservation.reservation_id,
      actualCostPence,
      inputTokens: providerOutput.inputTokens,
      outputTokens: providerOutput.outputTokens,
      diagnostics: providerOutput.responseId ? { response_id: providerOutput.responseId } : {},
    },
    client
  );

  await settleAiBudget(
    {
      reservationId: reservation.reservation_id,
      actualCostPence,
      inputTokens: providerOutput.inputTokens,
      outputTokens: providerOutput.outputTokens,
      outcome: "settled",
    },
    client
  );

  return { reservationId: reservation.reservation_id, result: providerOutput.result };
}
