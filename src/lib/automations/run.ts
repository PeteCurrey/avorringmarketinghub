import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { nextRun } from "@/lib/automations/schedule";
import { TASKS, type TaskResult } from "@/lib/automations/tasks";

const LOCK_MINUTES = 10;

interface AutomationRow {
  id: string;
  slug: string;
  cron_expression: string | null;
  enabled: boolean;
  source_config: { cursor?: string | null } | null;
}

const COLUMNS = "id, slug, cron_expression, enabled, source_config";

export interface RunOutcome {
  slug: string;
  ok: boolean;
  message: string;
  more: boolean;
}

/** Takes the lock, or returns null if another run holds it. */
async function claim(db: SupabaseClient, id: string, now: Date, onlyIfDue: boolean): Promise<{ row: AutomationRow; token: string } | null> {
  const token = crypto.randomUUID();
  let query = db
    .from("marketing_automations")
    .update({ lock_token: token, locked_until: new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString(), last_status: "running" })
    .eq("id", id)
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`);
  if (onlyIfDue) query = query.eq("enabled", true).or(`next_run_at.is.null,next_run_at.lte.${now.toISOString()}`);
  const { data, error } = await query.select(COLUMNS);
  if (error) throw new Error(error.message);
  const row = (data as AutomationRow[])[0];
  return row ? { row, token } : null;
}

async function carryOut(db: SupabaseClient, { row, token }: { row: AutomationRow; token: string }, now: Date): Promise<RunOutcome> {
  const { data: run, error: runError } = await db
    .from("marketing_automation_runs")
    .insert({ automation_id: row.id, status: "running", started_at: now.toISOString() })
    .select("id")
    .single();
  if (runError) console.error("Automation run not logged", { slug: row.slug, message: runError.message });

  let result: TaskResult | null = null;
  let failure: string | null = null;
  try {
    result = await TASKS[row.slug].run(db, row.source_config?.cursor ?? null, now);
    if (result.done === 0 && result.problems.length > 0) failure = result.problems.join(" ");
  } catch (err) {
    failure = err instanceof Error ? err.message : "Something went wrong.";
    console.error("Automation failed", { slug: row.slug, message: failure });
  }

  const finished = new Date().toISOString();
  const more = Boolean(result?.cursor);
  const problems = result?.problems.join(" ") || failure;
  const [saved] = await Promise.all([
    db
      .from("marketing_automations")
      .update({
        lock_token: null,
        locked_until: null,
        last_run_at: finished,
        last_status: failure ? "failed" : "succeeded",
        last_error: problems?.slice(0, 2000) ?? null,
        source_config: { ...row.source_config, cursor: result?.cursor ?? null },
        // More to do means due again straight away, so the next tick carries on.
        next_run_at: !row.enabled ? null : more ? finished : nextRun(row.cron_expression ?? "0 6 * * *", now).toISOString(),
      })
      .eq("id", row.id)
      .eq("lock_token", token),
    run
      ? db
          .from("marketing_automation_runs")
          .update({
            status: failure ? "failed" : "succeeded",
            items_processed: result?.done ?? 0,
            error_message: problems?.slice(0, 2000) ?? null,
            finished_at: finished,
          })
          .eq("id", run.id)
      : null,
  ]);
  if (saved.error) throw new Error(`The run finished but couldn't be recorded: ${saved.error.message}`);

  return { slug: row.slug, ok: !failure, message: failure ?? [result!.message, ...result!.problems].join(" "), more };
}

/** Runs the automation that has been due longest, if there is one. Called every 15 minutes. */
export async function runNextDue(db: SupabaseClient, now: Date = new Date()): Promise<RunOutcome | null> {
  const { data, error } = await db
    .from("marketing_automations")
    .select("id")
    .in("slug", Object.keys(TASKS))
    .eq("enabled", true)
    .or(`next_run_at.is.null,next_run_at.lte.${now.toISOString()}`)
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`)
    .order("next_run_at", { ascending: true, nullsFirst: true });
  if (error) throw new Error(error.message);
  for (const { id } of data as Array<{ id: string }>) {
    const claimed = await claim(db, id, now, true);
    if (claimed) return carryOut(db, claimed, now);
  }
  return null;
}

/** Runs one now because the owner asked, whether or not it's switched on. */
export async function runNow(db: SupabaseClient, slug: string, now: Date = new Date()): Promise<RunOutcome> {
  if (!Object.hasOwn(TASKS, slug)) throw new Error("This app can't run that automation.");
  const { data, error } = await db.from("marketing_automations").select("id").eq("slug", slug).limit(1);
  if (error) throw new Error(error.message);
  const id = (data as Array<{ id: string }>)[0]?.id;
  if (!id) throw new Error("That automation isn't in the database.");
  const claimed = await claim(db, id, now, false);
  if (!claimed) return { slug, ok: false, message: "It's already running. Try again in a few minutes.", more: false };
  return carryOut(db, claimed, now);
}
