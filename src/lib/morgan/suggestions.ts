import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { FIELDS, parseRecord, publicUrl, type RecordKind } from "@/lib/marketing/records";
import { APPROVE_LABEL, RECORD_KINDS, type Suggestion, type SuggestionKind } from "@/lib/morgan/labels";

/** The five parts of a score, and how much each counts. From MARKETING_OPPORTUNITY_MANAGEMENT_DESIGN.md. */
const WEIGHTS = { strategic_relevance: 0.25, commercial_potential: 0.25, evidence_confidence: 0.2, timing_urgency: 0.15, competitive_advantage: 0.15 } as const;
const score = z.number().int().min(0).max(100);
const line = z.string().trim().min(1).max(500);

export const suggestionSchema = z.object({
  title: z.string().trim().min(5).max(120).describe("What to do, starting with a verb"),
  kind: z.enum(["task", "campaign", "opportunity", "event", "keyword", "competitor", "news_feed"]).describe("task for a job to do. The others add that record when approved"),
  action: z.string().trim().min(5).max(800).describe("Exactly what the owner should do, step by step if needed"),
  view: z.string().trim().min(5).max(800).describe("Your own view: why this matters now"),
  facts: z.array(z.object({ text: line, url: z.string().max(500).optional().describe("Where it was found, if online") })).min(1).max(6).describe("Only what you checked with a tool or online"),
  estimates: z.array(line).max(4).optional().describe("Other people's estimates, or your own sums. Say whose"),
  scores: z.object({ strategic_relevance: score, commercial_potential: score, evidence_confidence: score, timing_urgency: score, competitive_advantage: score }),
  draft: z.string().trim().max(5000).optional().describe("The full words to use, if there's anything to write"),
  details: z.record(z.string(), z.string().max(4000)).optional().describe("For every kind except task: the record's fields, as listed in this tool's description"),
});
export type NewSuggestion = z.infer<typeof suggestionSchema>;

const listFields = (kind: RecordKind) =>
  FIELDS[kind]
    .map((f) => `${f.name}${f.required ? " (needed)" : ""}${f.options ? ` = ${f.options.map((o) => o.value).join(" | ")}` : f.type === "date" ? " = YYYY-MM-DD" : f.type === "money" ? " = pounds, digits only" : f.type === "url" ? " = web address" : ""}`)
    .join("; ");

export const suggestionHelp = `Put a suggestion in front of the owner to approve or turn down. Nothing happens until they approve it. Save only things worth their time.
Fields for details:
${Object.entries(RECORD_KINDS).map(([k, r]) => `${k}: ${listFields(r)}`).join("\n")}`;

export function totalScore(s: NewSuggestion["scores"]): number {
  return Math.round(Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + s[k as keyof typeof WEIGHTS] * w, 0));
}

/** The record's form, filled in as if the owner had typed it. Null for a task, which has no record. */
export function recordForm(kind: SuggestionKind, details: Record<string, string>): { recordKind: RecordKind; form: FormData } | null {
  if (kind === "task") return null;
  const recordKind = RECORD_KINDS[kind];
  const form = new FormData();
  for (const f of FIELDS[recordKind]) {
    const value = f.type === "checkbox" ? f.initial : (details[f.name] ?? f.initial);
    if (value) form.set(f.name, value);
  }
  return { recordKind, form };
}

/** The details in words, for the owner to check before saying yes. */
export function describeDetails(s: Suggestion): Array<{ label: string; text: string }> {
  if (s.kind === "task") return [];
  return FIELDS[RECORD_KINDS[s.kind]].flatMap((f) => {
    const value = s.details[f.name];
    return value ? [{ label: f.label, text: f.options?.find((o) => o.value === value)?.label ?? value }] : [];
  });
}

interface SuggestionRow {
  id: string;
  title: string;
  category: string;
  summary: string;
  recommended_action: string;
  opportunity_score: number | null;
  supporting_evidence: { facts?: Suggestion["facts"]; estimates?: string[]; draft?: string; details?: Record<string, string> } | null;
  owner_decision: Suggestion["decision"];
  feedback_label: string | null;
  owner_feedback: string | null;
  outcome_recorded_at: string | null;
  created_at: string;
}

const COLUMNS = "id, title, category, summary, recommended_action, opportunity_score, supporting_evidence, owner_decision, feedback_label, owner_feedback, outcome_recorded_at, created_at";

export const fromRow = (r: SuggestionRow): Suggestion => ({
  id: r.id,
  title: r.title,
  kind: Object.hasOwn(APPROVE_LABEL, r.category) ? (r.category as SuggestionKind) : "task",
  action: r.recommended_action,
  view: r.summary,
  facts: r.supporting_evidence?.facts ?? [],
  estimates: r.supporting_evidence?.estimates ?? [],
  draft: r.supporting_evidence?.draft ?? null,
  details: r.supporting_evidence?.details ?? {},
  score: r.opportunity_score,
  decision: r.owner_decision,
  feedback: r.feedback_label,
  note: r.owner_feedback,
  done: r.outcome_recorded_at !== null,
  createdAt: r.created_at,
});

export async function listSuggestions(db: SupabaseClient, limit = 100): Promise<Suggestion[]> {
  const { data, error } = await db.from("marketing_recommendations").select(COLUMNS).order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(`Couldn't read Morgan's suggestions: ${error.message}`);
  return (data as SuggestionRow[]).map(fromRow);
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z\d]+/g, " ").trim();

/** Saves one for the owner to look at. Throws a message Morgan can act on. */
export async function saveSuggestion(db: SupabaseClient, s: NewSuggestion, before: Suggestion[]): Promise<Suggestion> {
  const record = recordForm(s.kind, s.details ?? {});
  const checked = record && parseRecord(record.recordKind, record.form);
  if (checked && "error" in checked) throw new Error(`Not saved. In details: ${checked.error}`);
  const facts = s.facts.map((f) => ({ text: f.text, url: f.url ? publicUrl(f.url) : undefined }));
  const wrong = facts.findIndex((f) => f.url === null);
  if (wrong >= 0) throw new Error(`Not saved. "${s.facts[wrong].url}" isn't a full public web address.`);
  if (before.some((o) => plain(o.title) === plain(s.title) && !o.done)) {
    throw new Error("Not saved. That has been suggested before. Leave it, or suggest something different.");
  }
  const total = totalScore(s.scores);
  const { data, error } = await db
    .from("marketing_recommendations")
    .insert({
      title: s.title,
      category: s.kind,
      summary: s.view,
      recommended_action: s.action,
      opportunity_score: total,
      confidence_level: s.scores.evidence_confidence >= 70 ? "high" : s.scores.evidence_confidence >= 40 ? "medium" : "low",
      supporting_evidence: { facts, estimates: s.estimates ?? [], draft: s.draft || undefined, details: s.details ?? {}, scores: s.scores },
      citations: facts.flatMap((f) => (f.url ? [f.url] : [])),
    })
    .select(COLUMNS);
  if (error) throw new Error("Not saved. The database didn't answer.");
  return fromRow((data as SuggestionRow[])[0]);
}
