"use server";

import { revalidatePath } from "next/cache";
import { nextRun } from "@/lib/automations/schedule";
import { runNow } from "@/lib/automations/run";
import { GOOGLE_TASK, TASKS } from "@/lib/automations/tasks";
import { checkKey, MODELS } from "@/lib/ai/openai";
import { requireOwner, type OwnerSession } from "@/lib/auth/owner";
import { choosePart, collectGoogle, disconnectGoogle, isPart, recheckGoogle } from "@/lib/google/connection";
import { KEPT_WHEN_REMOVED, TABLE } from "@/lib/marketing/data";
import { isPeriod } from "@/lib/marketing/performance";
import { campaignCode, FIELDS, parseRecord, type RecordKind, type RecordValues } from "@/lib/marketing/records";
import { startConversation } from "@/lib/morgan/chat";
import { REJECT_REASONS } from "@/lib/morgan/labels";
import { fromRow, recordForm } from "@/lib/morgan/suggestions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface ActionResult {
  error?: string;
  message?: string;
}

type Db = ReturnType<typeof createSupabaseAdminClient>;

const isKind = (v: unknown): v is RecordKind => typeof v === "string" && Object.hasOwn(FIELDS, v);
const isId = (v: unknown): v is string => typeof v === "string" && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v);

const NOT_SAVED = "That wasn't saved. Try again in a moment.";

const DUPLICATE: Partial<Record<RecordKind, string>> = {
  keywords: "That search phrase is already on your list for this area.",
};

/** The change itself is already saved by now, so a missing log entry is only reported to the server log. */
async function audit(db: Db, owner: OwnerSession, action: string, type: string, id: string) {
  const { error } = await db
    .from("marketing_audit_logs")
    .insert({ actor_id: owner.id, actor_name: owner.name, action, entity_type: type, entity_id: id });
  if (error) console.error("Audit entry not saved", { action, type, message: error.message });
}

const refresh = () => revalidatePath("/", "layout");

/** Makes the watched pages match the list, leaving the history of the ones that stay. */
async function saveWatchedPages(db: Db, competitorId: string, wanted: string[]): Promise<boolean> {
  const { data, error } = await db.from("marketing_competitor_domains").select("id, url").eq("competitor_id", competitorId);
  if (error) return false;
  const have = data as Array<{ id: string; url: string }>;
  const gone = have.filter((p) => !wanted.includes(p.url)).map((p) => p.id);
  const added = wanted.filter((url) => !have.some((p) => p.url === url));
  if (added.length > 0) {
    const { error: addError } = await db
      .from("marketing_competitor_domains")
      .insert(added.map((url) => ({ competitor_id: competitorId, url, page_type: "page" })));
    if (addError) return false;
  }
  if (gone.length > 0) {
    const { error: goneError } = await db.from("marketing_competitor_domains").delete().in("id", gone);
    if (goneError) return false;
  }
  return true;
}

/** A code no other campaign has, including ones taken off the list, so links never get mixed up. */
async function unusedCode(db: Db, name: string): Promise<string> {
  const base = campaignCode(name);
  for (let n = 1; n <= 50; n++) {
    const code = n === 1 ? base : `${base}-${n}`;
    const { data } = await db.from("marketing_campaigns").select("id").eq("utm_campaign", code).limit(1);
    if (data?.length === 0) return code;
  }
  return `${base}-${Date.now()}`;
}

/** Values the form doesn't hold. */
async function fillIn(db: Db, kind: RecordKind, id: string | null, values: RecordValues): Promise<RecordValues> {
  if (kind === "sources") return { ...values, source_type: "rss" };
  if (kind === "campaigns" && !id) return { ...values, utm_campaign: await unusedCode(db, String(values.name)) };
  if (kind === "keywords") {
    let before: number | null = null;
    if (id) {
      const { data } = await db.from("marketing_keywords").select("current_ranking").eq("id", id).limit(1);
      before = (data as Array<{ current_ranking: number | null }> | null)?.[0]?.current_ranking ?? null;
    }
    if (values.current_ranking !== before) {
      return { ...values, previous_ranking: before, last_checked_at: new Date().toISOString() };
    }
  }
  return values;
}

export async function saveRecordAction(kind: unknown, id: unknown, form: FormData): Promise<ActionResult> {
  const owner = await requireOwner();
  if (!isKind(kind) || (id !== null && !isId(id))) return { error: NOT_SAVED };
  const parsed = parseRecord(kind, form);
  if ("error" in parsed) return parsed;

  const db = createSupabaseAdminClient();
  const { pages, ...rest } = parsed.values;
  const values = await fillIn(db, kind, id, rest);
  const { data, error } = id
    ? await db.from(TABLE[kind]).update(values).eq("id", id).select("id")
    : await db.from(TABLE[kind]).insert(values).select("id");
  if (error) {
    if (error.code === "23505") return { error: DUPLICATE[kind] ?? "That's already on your list." };
    console.error("Record not saved", { kind, code: error.code, message: error.message });
    return { error: NOT_SAVED };
  }
  const savedId = (data as Array<{ id: string }>)[0]?.id;
  if (!savedId) return { error: "That's no longer on your list. Refresh the page." };

  await audit(db, owner, id ? "updated" : "created", kind, savedId);
  if (kind === "competitors" && !(await saveWatchedPages(db, savedId, pages as string[]))) {
    refresh();
    // A second press must edit the saved competitor, not add another, so the form closes with this message.
    return { message: "Saved, but the pages to watch weren't. Open it again and re-save." };
  }
  refresh();
  return { message: "Saved." };
}

export async function removeRecordAction(kind: unknown, id: unknown): Promise<ActionResult> {
  const owner = await requireOwner();
  if (!isKind(kind) || !isId(id)) return { error: "That wasn't removed. Try again in a moment." };
  const db = createSupabaseAdminClient();
  const table = db.from(TABLE[kind]);
  const { error } = KEPT_WHEN_REMOVED.has(kind)
    ? await table.update({ archived_at: new Date().toISOString() }).eq("id", id)
    : await table.delete().eq("id", id);
  if (error) {
    console.error("Record not removed", { kind, code: error.code, message: error.message });
    return { error: "That wasn't removed. Try again in a moment." };
  }
  await audit(db, owner, "removed", kind, id);
  refresh();
  return { message: "Removed." };
}

/** One alert, or all of them when no id is given. */
export async function markReadAction(id: string | null): Promise<ActionResult> {
  await requireOwner();
  if (id !== null && !isId(id)) return { error: NOT_SAVED };
  let query = createSupabaseAdminClient()
    .from("marketing_notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  if (id) query = query.eq("id", id);
  const { error } = await query;
  if (error) return { error: NOT_SAVED };
  refresh();
  return {};
}

export async function savePeriodAction(period: unknown): Promise<ActionResult> {
  const owner = await requireOwner();
  if (!isPeriod(period)) return { error: NOT_SAVED };
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("marketing_settings")
    .update({ default_reporting_period: period })
    .eq("singleton_key", "default")
    .select("id");
  if (error || data.length === 0) return { error: NOT_SAVED };
  await audit(db, owner, "updated", "settings", "default_reporting_period");
  refresh();
  return { message: "Saved." };
}

export async function switchAutomationAction(slug: unknown, on: unknown): Promise<ActionResult> {
  const owner = await requireOwner();
  if (typeof slug !== "string" || !Object.hasOwn(TASKS, slug) || typeof on !== "boolean") return { error: NOT_SAVED };
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("marketing_automations").select("cron_expression").eq("slug", slug).limit(1);
  const row = (data as Array<{ cron_expression: string | null }> | null)?.[0];
  if (error || !row) return { error: NOT_SAVED };
  const { error: saveError } = await db
    .from("marketing_automations")
    .update({ enabled: on, next_run_at: on ? nextRun(row.cron_expression ?? "0 6 * * *").toISOString() : null })
    .eq("slug", slug);
  if (saveError) return { error: NOT_SAVED };
  await audit(db, owner, on ? "switched on" : "switched off", "automation", slug);
  refresh();
  return { message: on ? "Switched on." : "Switched off." };
}

/** Doesn't redraw the page: a long job may have used up the requests Cloudflare allows, so the button does it after. */
export async function runAutomationAction(slug: string): Promise<ActionResult> {
  const owner = await requireOwner();
  const db = createSupabaseAdminClient();
  try {
    const outcome = await runNow(db, slug);
    await audit(db, owner, "ran", "automation", slug);
    if (!outcome.ok) return { error: outcome.message };
    return { message: outcome.more ? `${outcome.message} There are more to do: press Run now again to carry on.` : outcome.message };
  } catch (err) {
    console.error("Run now failed", { slug, err });
    return { error: "That couldn't be run. Try again in a moment." };
  }
}

const GONE = "That's already been dealt with. Refresh the page.";

/** Says yes. The record is made with the same form and checks as adding it by hand. */
export async function approveSuggestionAction(id: unknown): Promise<ActionResult> {
  const owner = await requireOwner();
  if (!isId(id)) return { error: NOT_SAVED };
  const db = createSupabaseAdminClient();
  // Taken first, so a second press can't add the record twice.
  const { data, error } = await db
    .from("marketing_recommendations")
    .update({ owner_decision: "approved", feedback_label: "valuable", decided_by: owner.name, decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_decision", "pending")
    .select("*");
  if (error) return { error: NOT_SAVED };
  if (data.length === 0) return { error: GONE };

  const suggestion = fromRow(data[0]);
  const record = recordForm(suggestion.kind, suggestion.details);
  if (record) {
    const saved = await saveRecordAction(record.recordKind, null, record.form).catch(() => ({ error: NOT_SAVED }) as ActionResult);
    if (saved.error) {
      await db.from("marketing_recommendations").update({ owner_decision: "pending", feedback_label: null, decided_by: null, decided_at: null }).eq("id", id);
      return { error: saved.error };
    }
  }
  await audit(db, owner, "approved", "suggestion", id);
  refresh();
  return { message: "Saved." };
}

export async function rejectSuggestionAction(id: unknown, reason: unknown, note: unknown): Promise<ActionResult> {
  const owner = await requireOwner();
  if (!isId(id) || typeof reason !== "string" || !Object.hasOwn(REJECT_REASONS, reason) || typeof note !== "string") return { error: NOT_SAVED };
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("marketing_recommendations")
    .update({ owner_decision: "rejected", feedback_label: reason, owner_feedback: note.trim().slice(0, 500) || null, decided_by: owner.name, decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_decision", "pending")
    .select("id");
  if (error) return { error: NOT_SAVED };
  if (data.length === 0) return { error: GONE };
  await audit(db, owner, "turned down", "suggestion", id);
  refresh();
  return { message: "Saved." };
}

export async function finishSuggestionAction(id: unknown): Promise<ActionResult> {
  const owner = await requireOwner();
  if (!isId(id)) return { error: NOT_SAVED };
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("marketing_recommendations")
    .update({ feedback_label: "successfully_actioned", outcome_recorded_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_decision", "approved")
    .is("outcome_recorded_at", null)
    .select("id");
  if (error) return { error: NOT_SAVED };
  if (data.length === 0) return { error: GONE };
  await audit(db, owner, "finished", "suggestion", id);
  refresh();
  return { message: "Saved." };
}

export async function newChatAction(): Promise<ActionResult> {
  await requireOwner();
  try {
    await startConversation(createSupabaseAdminClient());
  } catch {
    return { error: "A new chat couldn't be started. Try again in a moment." };
  }
  refresh();
  return {};
}

/** Switches on everything Morgan does without being asked. */
export async function startMorganAction(): Promise<ActionResult> {
  await requireOwner();
  for (const slug of Object.keys(TASKS).filter((s) => TASKS[s].needs === "openai")) {
    const result = await switchAutomationAction(slug, true);
    if (result.error) return result;
  }
  return { message: "Switched on." };
}

export async function checkOpenAiAction(): Promise<ActionResult> {
  const owner = await requireOwner();
  const db = createSupabaseAdminClient();
  try {
    await checkKey(db);
  } catch (err) {
    refresh();
    return { error: err instanceof Error ? err.message : NOT_SAVED };
  }
  await audit(db, owner, "checked", "account", "openai");
  refresh();
  return { message: "Your OpenAI key works." };
}

export async function saveMorganAction(form: FormData): Promise<ActionResult> {
  const owner = await requireOwner();
  const instructions = String(form.get("instructions") ?? "").trim();
  const model = String(form.get("model") ?? "");
  const pounds = (name: string) => Math.round(Number(String(form.get(name) ?? "").replace(/[£,\s]/g, "") || NaN) * 100);
  const [daily, monthly] = [pounds("daily"), pounds("monthly")];
  if (instructions.length > 20_000) return { error: "That's too long for Morgan to keep in mind. Keep it under 20,000 characters." };
  if (!MODELS.some((m) => m.id === model)) return { error: "Choose a model." };
  if (![daily, monthly].every((n) => Number.isFinite(n) && n >= 0 && n <= 100_000)) return { error: "Check the spending limits. Each can be up to £1,000." };
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("marketing_settings")
    .update({ ai_research_instructions: instructions, ai_model: model, ai_max_daily_spend_pence: daily, ai_max_monthly_spend_pence: monthly })
    .eq("singleton_key", "default")
    .select("id");
  if (error || data.length === 0) return { error: NOT_SAVED };
  await audit(db, owner, "updated", "settings", "morgan");
  refresh();
  return { message: "Saved." };
}

const GOOGLE_FAILED = "That didn't work. Try again in a moment.";

async function readGoogleAgain(db: Db): Promise<ActionResult> {
  const result = await collectGoogle(db, null, new Date());
  refresh();
  return result.problems.length > 0 ? { error: result.problems.join(" ") } : { message: result.message };
}

export async function choosePartAction(part: unknown, id: unknown): Promise<ActionResult> {
  const owner = await requireOwner();
  if (!isPart(part) || typeof id !== "string") return { error: NOT_SAVED };
  const db = createSupabaseAdminClient();
  try {
    if (!(await choosePart(db, part, id))) return { error: "Choose one from the list." };
    await audit(db, owner, "chose", "account", part);
    return await readGoogleAgain(db);
  } catch (err) {
    refresh();
    return { error: err instanceof Error ? err.message : GOOGLE_FAILED };
  }
}

export async function recheckGoogleAction(): Promise<ActionResult> {
  await requireOwner();
  const db = createSupabaseAdminClient();
  try {
    await recheckGoogle(db);
    return await readGoogleAgain(db);
  } catch (err) {
    refresh();
    return { error: err instanceof Error ? err.message : GOOGLE_FAILED };
  }
}

export async function disconnectGoogleAction(): Promise<ActionResult> {
  const owner = await requireOwner();
  const db = createSupabaseAdminClient();
  try {
    const { cancelled } = await disconnectGoogle(db);
    await db.from("marketing_automations").update({ enabled: false, next_run_at: null }).eq("slug", GOOGLE_TASK);
    await audit(db, owner, "disconnected", "account", "google");
    refresh();
    return { message: cancelled ? "Disconnected." : "Disconnected here. Google didn't confirm it, so remove the access at myaccount.google.com/connections too." };
  } catch {
    return { error: GOOGLE_FAILED };
  }
}
