import type OpenAI from "openai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { checkKey, getAiConnection, getAiSettings, isOpenAiConfigured, openAi, openAiProblem, withinBudget, type AiSettings } from "@/lib/ai/openai";
import { rules } from "@/lib/morgan/brief";
import { toolsFor, type MorganTool } from "@/lib/morgan/tools";

const MAX_STEPS = 12;
/** Cloudflare's free plan stops anything that makes 50 outside requests. The rest are used to open, record and save the work. */
const MAX_REQUESTS = 30;
const MAX_ANSWER = 12_000;
const LONGEST_RESULT = 60_000;

export interface Turn {
  role: "user" | "assistant";
  content: string;
}

interface Work {
  area: string;
  messages: Turn[];
  ownerName: string | null;
  estimatePence: number;
  /** Set for background work, where nobody is waiting. */
  seconds?: number;
  onText?: (text: string) => void;
  onStep?: (step: string) => void;
}

export interface Answer {
  text: string;
  /** The ids of any suggestions saved along the way. */
  saved: string[];
}

export async function runTool(tools: MorganTool[], name: string, args: string): Promise<string> {
  const tool = tools.find((t) => t.name === name);
  if (!tool) return "There's no tool with that name.";
  let input: unknown;
  try {
    input = JSON.parse(args || "{}");
  } catch {
    return "Those details weren't valid JSON. Try again.";
  }
  const parsed = tool.schema.safeParse(input);
  if (!parsed.success)
    return `Those details aren't valid: ${parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".")} ${i.message}`)
      .join("; ")}`;
  try {
    const result = await tool.run(parsed.data as never);
    return (typeof result === "string" ? result : JSON.stringify(result)).slice(0, LONGEST_RESULT);
  } catch (err) {
    console.error("Morgan's lookup failed", { name, message: err instanceof Error ? err.message : "unknown" });
    // A refused suggestion says why, so it can be put right. Anything else is only a failed lookup.
    return name === "suggest" && err instanceof Error ? err.message : "That couldn't be looked up just now. Say so, rather than guessing.";
  }
}

/** Morgan's one way of working: read, search, think, save suggestions, answer. */
export async function askMorgan(db: SupabaseClient, work: Work, api: Pick<OpenAI, "responses" | "models"> = openAi()): Promise<Answer> {
  if (!isOpenAiConfigured()) throw new Error("Morgan needs your OpenAI key. See Linked accounts in Settings.");
  if ((await getAiConnection(db)).models.length === 0) await checkKey(db, api);
  const settings = await getAiSettings(db);
  try {
    return await withinBudget(db, { area: work.area, model: settings.model, estimatePence: work.estimatePence }, (meter) =>
      converse(db, settings, work, api, meter),
    );
  } catch (err) {
    console.error("Morgan stopped", err instanceof Error ? err.message : "unknown");
    throw new Error(openAiProblem(err));
  }
}

async function converse(
  db: SupabaseClient,
  settings: AiSettings,
  work: Work,
  api: Pick<OpenAI, "responses">,
  meter: { unknown: boolean; readonly cost: number; add: (usage: OpenAI.Responses.ResponseUsage | undefined, searches: number) => void },
): Promise<Answer> {
  const saved: string[] = [];
  const tools = toolsFor(db, settings, (id) => saved.push(id));
  const timeout = (work.seconds ?? settings.maxSeconds) * 1000;
  const options = { signal: AbortSignal.timeout(timeout), timeout };
  let input: OpenAI.Responses.ResponseInput = work.messages.map((m) => ({ role: m.role, content: m.content }));
  let previous: string | undefined;
  let requests = 0;

  for (let step = 0; step < MAX_STEPS; step++) {
    // Out of steps or requests, or well over the usual cost, so it has to answer with what it has.
    const finish = step === MAX_STEPS - 1 || requests >= MAX_REQUESTS - 1 || meter.cost > work.estimatePence * 2;
    meter.unknown = true;
    requests++;
    const request = {
      model: settings.model,
      instructions: rules(settings, work.ownerName, new Date()),
      input,
      previous_response_id: previous,
      max_output_tokens: MAX_ANSWER,
      // The older models don't think first, and refuse this setting.
      ...(settings.model.startsWith("gpt-4") ? {} : { reasoning: { effort: settings.reasoning } }),
      tool_choice: finish ? ("none" as const) : ("auto" as const),
      tools: [
        {
          type: "web_search" as const,
          user_location: { type: "approximate" as const, country: "GB", city: "Chesterfield", region: "Derbyshire", timezone: "Europe/London" },
        },
        ...tools.map((t) => ({ type: "function" as const, name: t.name, description: t.description, parameters: parameters(t.schema), strict: false })),
      ],
    } satisfies OpenAI.Responses.ResponseCreateParamsNonStreaming;
    let response: OpenAI.Responses.Response;
    try {
      if (work.onText) {
        const stream = api.responses.stream(request, options);
        stream.on("response.output_text.delta", (e) => work.onText?.(e.delta));
        stream.on("response.output_item.added", (e) => e.item.type === "web_search_call" && work.onStep?.("Searching the web"));
        response = await stream.finalResponse();
      } else {
        // Nobody is watching, so it's sent in one piece, which is less work for the server.
        response = await api.responses.create(request, options);
      }
    } catch (err) {
      // Turned away before it started, so there's nothing to pay for.
      if (typeof (err as { status?: unknown }).status === "number") meter.unknown = false;
      throw err;
    }
    meter.add(response.usage, response.output.filter((o) => o.type === "web_search_call").length);

    const calls = response.output.filter((o) => o.type === "function_call");
    if (calls.length > 0 && response.status === "completed") {
      work.onStep?.(tools.find((t) => t.name === calls[0].name)?.step ?? "Looking that up");
      const results: string[] = [];
      const run = async (i: number) => {
        const cost = tools.find((t) => t.name === calls[i].name)?.requests ?? 1;
        // One is kept back for the answer itself.
        if (requests + cost > MAX_REQUESTS - 1) results[i] = "Not done: you've used all your lookups. Answer now with what you have, and say what you didn't get to.";
        else {
          requests += cost;
          results[i] = await runTool(tools, calls[i].name, calls[i].arguments);
        }
      };
      const order = calls.map((_, i) => i);
      // Suggestions go one at a time, so two alike can't both be saved.
      for (const i of order.filter((i) => calls[i].name === "suggest")) await run(i);
      await Promise.all(order.filter((i) => calls[i].name !== "suggest").map(run));
      input = calls.map((c, i) => ({ type: "function_call_output" as const, call_id: c.call_id, output: results[i] }));
      previous = response.id;
      continue;
    }
    const text = response.output_text.trim();
    if (response.status !== "completed" || !text) {
      throw new Error(
        response.incomplete_details?.reason === "content_filter" ? "OpenAI wouldn't answer that one." : "Morgan didn't finish the answer. Try again.",
      );
    }
    return { text, saved };
  }
  throw new Error("Morgan went round in circles on that. Try a smaller question.");
}

function parameters(schema: z.ZodType): Record<string, unknown> {
  const json: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete json.$schema;
  return json;
}
