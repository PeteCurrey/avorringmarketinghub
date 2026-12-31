import { afterEach, describe, expect, it, vi } from "vitest";
import { rules } from "@/lib/morgan/brief";
import { recordForm, suggestionSchema, totalScore } from "@/lib/morgan/suggestions";
import { readOurPage } from "@/lib/morgan/tools";
import { bestChoice } from "@/lib/google/connection";
import { Meter } from "@/lib/ai/openai";
import { parseRecord } from "@/lib/marketing/records";
import { seal, unseal } from "@/lib/seal";

afterEach(() => vi.unstubAllEnvs());

const settings = { model: "gpt-6.2-sol", reasoning: "medium" as const, instructions: "", maxSeconds: 120, dailyCapPence: 500, monthlyCapPence: 5000, permissions: {} };

describe("Morgan", () => {
  it("keeps the owner's own instructions in mind", () => {
    expect(rules({ ...settings, instructions: "Never discount." }, "Test", new Date())).toContain("Never discount.");
    expect(rules(settings, null, new Date())).not.toContain("What the owner has told you");
  });

  it("scores with the agreed weights", () => {
    expect(totalScore({ strategic_relevance: 100, commercial_potential: 0, evidence_confidence: 0, timing_urgency: 0, competitive_advantage: 0 })).toBe(25);
    expect(totalScore({ strategic_relevance: 80, commercial_potential: 80, evidence_confidence: 80, timing_urgency: 80, competitive_advantage: 80 })).toBe(80);
  });

  it("must give at least one fact", () => {
    const s = { title: "Ring the club", kind: "task", action: "Ring them.", view: "They ride here.", facts: [], scores: { strategic_relevance: 1, commercial_potential: 1, evidence_confidence: 1, timing_urgency: 1, competitive_advantage: 1 } };
    expect(suggestionSchema.safeParse(s).success).toBe(false);
    expect(suggestionSchema.safeParse({ ...s, facts: [{ text: "Seen on their page" }] }).success).toBe(true);
  });

  it("puts records through the same checks as the form", () => {
    const check = (d: Record<string, string>) => {
      const r = recordForm("event", d)!;
      return parseRecord(r.recordKind, r.form);
    };
    expect(check({ name: "Ride", start_date: "2027-02-30", event_category: "Club ride" })).toHaveProperty("error");
    expect(check({ name: "Ride", start_date: "2027-02-20", event_category: "Club ride" })).toMatchObject({ values: { name: "Ride", status: "confirmed" } });
    expect(recordForm("task", {})).toBeNull();
  });

  it("only reads public pages of our own site", async () => {
    for (const path of ["https://evil.example.com/", "//evil.example.com", "/admin", "/account/x", "/api/health"]) expect(await readOurPage(path)).toMatch(/^Only public pages/);
  });

  it("adds up the cost, rounding up", () => {
    const meter = new Meter("gpt-6.2-sol");
    meter.add({ input_tokens: 100_000, output_tokens: 10_000 } as never, 2);
    expect(meter.cost).toBe(28);
  });
});

describe("Linked accounts", () => {
  it("locks the sign-in so only this app can open it", () => {
    vi.stubEnv("MARKETING_AUTH_SECRET", "a".repeat(40));
    const sealed = seal("token");
    expect(sealed).not.toContain("token");
    expect(unseal(sealed)).toBe("token");
    vi.stubEnv("MARKETING_AUTH_SECRET", "b".repeat(40));
    expect(unseal(sealed)).toBeNull();
  });

  it("finds our own website, and never guesses between others", () => {
    const site = (id: string) => ({ id, name: id });
    expect(bestChoice([site("https://a.example/"), site("https://www.avorria.com/"), site("sc-domain:avorria.com")])).toBe("sc-domain:avorria.com");
    expect(bestChoice([site("properties/1"), site("properties/2")])).toBeUndefined();
    expect(bestChoice([site("properties/1")])).toBe("properties/1");
  });
});
