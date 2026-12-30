import { describe, expect, it } from "vitest";
import { checkAiBudget, estimateCostPence } from "@/lib/ai/budget";

describe("OpenAI cost & budget guardrails", () => {
  const baseConfig = {
    aiModel: "gpt-4.1",
    aiReasoningLevel: "medium" as const,
    dailyCapPence: 500,
    monthlyCapPence: 5000,
    perWorkflowCapPence: {
      "competitor-analysis": 150,
    },
  };

  it("estimates token cost conservatively in pence", () => {
    expect(estimateCostPence("gpt-4.1", 10_000, 2_000)).toBeGreaterThan(0);
    expect(estimateCostPence("gpt-4.1-mini", 10_000, 2_000)).toBeLessThan(
      estimateCostPence("gpt-4.1", 10_000, 2_000)
    );
  });

  it("suspends non-essential jobs when daily, monthly, or workflow budgets are exceeded", () => {
    expect(
      checkAiBudget(baseConfig, { dailySpendPence: 100, monthlySpendPence: 1000, workflowDailySpendPence: 50 }, "competitor-analysis")
    ).toEqual({ allowed: true, suspendNonEssential: false });

    expect(
      checkAiBudget(baseConfig, { dailySpendPence: 500, monthlySpendPence: 1000, workflowDailySpendPence: 50 }, "competitor-analysis").suspendNonEssential
    ).toBe(true);

    expect(
      checkAiBudget(baseConfig, { dailySpendPence: 100, monthlySpendPence: 5000, workflowDailySpendPence: 50 }, "competitor-analysis").suspendNonEssential
    ).toBe(true);

    expect(
      checkAiBudget(baseConfig, { dailySpendPence: 200, monthlySpendPence: 1000, workflowDailySpendPence: 150 }, "competitor-analysis").allowed
    ).toBe(false);
  });
});
