import OpenAI from "openai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reserveAiBudget, settleAiBudget } from "@/lib/ai/budget";

/** The models Morgan can use, best value first. Prices are pence per million words-or-so (tokens), rounded up. */
export const MODELS: Array<{ id: string; name: string; about: string; read: number; write: number }> = [
  { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", about: "The best balance", read: 170, write: 850 },
  { id: "gpt-6.3-astra", name: "GPT-6.3 Astra", about: "The most able, about four times the cost", read: 680, write: 3400 },
  { id: "gpt-6.1-terra", name: "GPT-6.1 Terra", about: "The cheapest, about half the cost", read: 85, write: 425 },
  { id: "gpt-4.1", name: "GPT-4.1", about: "Older", read: 170, write: 680 },
];
/** OpenAI charges for each web search as well. */
const SEARCH_PENCE = 0.85;

export const isOpenAiConfigured = (): boolean => Boolean(process.env.OPENAI_API_KEY);

let client: OpenAI | undefined;
export function openAi(): OpenAI {
  client ??= new OpenAI({ timeout: 120_000, maxRetries: 1 });
  return client;
}

/** What went wrong, in words the owner can act on. */
export function openAiProblem(err: unknown): string {
  if (err instanceof OpenAI.AuthenticationError) return "OpenAI doesn't accept the key. Check OPENAI_API_KEY in Cloudflare.";
  if (err instanceof OpenAI.RateLimitError) {
    return err.code === "insufficient_quota" ? "Your OpenAI account is out of credit. Top it up at platform.openai.com." : "OpenAI is busy. Try again in a minute.";
  }
  if (err instanceof OpenAI.PermissionDeniedError || err instanceof OpenAI.NotFoundError) return "Your OpenAI key can't use that model. Choose another in Settings.";
  if (err instanceof OpenAI.APIUserAbortError || err instanceof OpenAI.APIConnectionTimeoutError) return "That took too long, so Morgan stopped. Try a smaller question.";
  if (err instanceof OpenAI.APIConnectionError) return "OpenAI couldn't be reached. Try again in a moment.";
  if (err instanceof OpenAI.APIError) return `OpenAI answered with an error${err.status ? ` (${err.status})` : ""}.`;
  return err instanceof Error ? err.message : "Something went wrong.";
}

export interface AiSettings {
  model: string;
  reasoning: "low" | "medium" | "high";
  instructions: string;
  maxSeconds: number;
  dailyCapPence: number;
  monthlyCapPence: number;
  permissions: Record<string, boolean>;
}

export async function getAiSettings(db: SupabaseClient): Promise<AiSettings> {
  const { data, error } = await db
    .from("marketing_settings")
    .select("ai_model, ai_reasoning_level, ai_research_instructions, ai_max_execution_seconds, ai_max_daily_spend_pence, ai_max_monthly_spend_pence, ai_data_permissions")
    .eq("singleton_key", "default")
    .single();
  if (error) throw new Error(`Couldn't read Morgan's settings: ${error.message}`);
  return {
    model: data.ai_model,
    reasoning: (["low", "medium", "high"] as const).find((l) => l === data.ai_reasoning_level) ?? "medium",
    instructions: data.ai_research_instructions,
    maxSeconds: data.ai_max_execution_seconds,
    dailyCapPence: data.ai_max_daily_spend_pence,
    monthlyCapPence: data.ai_max_monthly_spend_pence,
    permissions: data.ai_data_permissions ?? {},
  };
}

export interface AiConnection {
  status: string;
  problem: string | null;
  /** The models this key can use, out of the ones above. */
  models: string[];
}

export async function getAiConnection(db: SupabaseClient): Promise<AiConnection> {
  const { data, error } = await db.from("marketing_integrations").select("status, last_error, config_metadata").eq("provider_key", "openai").limit(1);
  if (error) throw new Error(`Couldn't read the linked accounts: ${error.message}`);
  const row = (data as Array<{ status: string; last_error: string | null; config_metadata: { models?: string[] } | null }>)[0];
  return { status: row?.status ?? "not_configured", problem: row?.last_error ?? null, models: row?.config_metadata?.models ?? [] };
}

/** Asks OpenAI whether the key works and what it can use. This part is free. */
export async function checkKey(db: SupabaseClient, api: Pick<OpenAI, "models"> = openAi()): Promise<string[]> {
  const save = async (values: Record<string, unknown>) => {
    const { error } = await db.from("marketing_integrations").update(values).eq("provider_key", "openai");
    if (error) throw new Error(`The result wasn't saved: ${error.message}`);
  };
  let models: string[];
  try {
    const available = new Set((await api.models.list()).data.map((m) => m.id));
    models = MODELS.map((m) => m.id).filter((id) => available.has(id));
    if (models.length === 0) throw new Error("Your OpenAI key can't use any of the models Morgan works with.");
  } catch (err) {
    const problem = openAiProblem(err);
    await save({ status: "error", last_error: problem });
    throw new Error(problem);
  }
  const { data, error } = await db.from("marketing_settings").select("ai_model").eq("singleton_key", "default").single();
  if (error) throw new Error(`Couldn't read Morgan's settings: ${error.message}`);
  const before = await getAiConnection(db);
  // The first check moves off the model the database started with. After that the owner's choice stays.
  if (before.models.length === 0 || !models.includes(data.ai_model)) {
    const { error: saveError } = await db.from("marketing_settings").update({ ai_model: models[0] }).eq("singleton_key", "default");
    if (saveError) throw new Error(`The model wasn't saved: ${saveError.message}`);
  }
  await save({ status: "connected", last_error: null, last_verified_at: new Date().toISOString(), config_metadata: { models } });
  return models;
}

export interface Spend {
  today: number;
  month: number;
}

export async function getSpend(db: SupabaseClient, now: Date = new Date()): Promise<Spend> {
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const today = now.toISOString().slice(0, 10);
  const spend: Spend = { today: 0, month: 0 };
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("marketing_api_usage")
      .select("id, estimated_cost_pence, occurred_at")
      .in("reservation_status", ["reserved", "settled"])
      .gte("occurred_at", month)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`Couldn't read what Morgan has spent: ${error.message}`);
    for (const r of data as Array<{ estimated_cost_pence: number; occurred_at: string }>) {
      spend.month += r.estimated_cost_pence;
      if (new Date(r.occurred_at).toISOString().slice(0, 10) === today) spend.today += r.estimated_cost_pence;
    }
    if (data.length < 1000) return spend;
  }
}

/** Counts what a piece of work has really cost so far. */
export class Meter {
  read = 0;
  written = 0;
  private pence = 0;
  /** Set while an answer is on its way, because its cost isn't known until it ends. */
  unknown = false;

  constructor(private readonly model: string) {}

  add(usage: OpenAI.Responses.ResponseUsage | undefined, searches: number) {
    const price = MODELS.find((m) => m.id === this.model) ?? MODELS[1];
    this.read += usage?.input_tokens ?? 0;
    this.written += usage?.output_tokens ?? 0;
    this.pence += ((usage?.input_tokens ?? 0) * price.read + (usage?.output_tokens ?? 0) * price.write) / 1_000_000 + searches * SEARCH_PENCE;
    this.unknown = false;
  }

  get cost(): number {
    return Math.ceil(this.pence);
  }
}

/** Sets money aside first, so two pieces of work at once can't go over the limit, then records the real cost. */
export async function withinBudget<T>(db: SupabaseClient, job: { area: string; model: string; estimatePence: number }, work: (meter: Meter) => Promise<T>): Promise<T> {
  const held = await reserveAiBudget({ providerKey: "openai", featureArea: job.area, modelName: job.model, estimatedCostPence: job.estimatePence }, db);
  if (!held.allowed || !held.reservation_id) {
    throw new Error(/cap reached/.test(held.reason) ? `Morgan has reached your ${/monthly/i.test(held.reason) ? "monthly" : "daily"} spending limit.` : held.reason);
  }
  const meter = new Meter(job.model);
  try {
    return await work(meter);
  } finally {
    // An answer cut off part-way may still be charged for, so the full amount set aside is counted.
    const cost = meter.unknown ? Math.max(meter.cost, job.estimatePence) : meter.cost;
    await settleAiBudget({ reservationId: held.reservation_id, actualCostPence: cost, inputTokens: meter.read, outputTokens: meter.written, outcome: "settled" }, db).catch((err) =>
      console.error("AI cost not recorded", err instanceof Error ? err.message : "unknown")
    );
  }
}
