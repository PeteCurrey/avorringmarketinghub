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
