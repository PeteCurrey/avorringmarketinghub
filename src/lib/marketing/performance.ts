import type { SupabaseClient } from "@supabase/supabase-js";
import { DAY_MS, ukDate } from "@/lib/dates";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Figures worked out from the main Avorria admin's own records. Read only: nothing here
 * writes to those tables, and no customer details leave the server.
 */

export const PERIODS = { "7d": 7, "30d": 30, "90d": 90 } as const;
export type Period = keyof typeof PERIODS;
export const isPeriod = (v: unknown): v is Period => typeof v === "string" && Object.hasOwn(PERIODS, v);

/** The parts of a visit used here. The main admin's `Job` holds much more. */
export interface JobData {
  status: string;
  source?: string;
  /** The day of the visit. */
  date: string;
  heardFrom?: string;
  customer?: { email?: string };
  labourPence?: number;
  callOutPence?: number;
  travelFeePence?: number;
  parts?: Array<{ status: string; pence: number }>;
}

export interface JobRow {
  created_at: string;
  data: JobData;
}

export interface IntakeRow {
  created_at: string;
  kind: string;
  payload: Record<string, unknown> | null;
}

export interface Tally {
  label: string;
  count: number;
}

export interface PeriodFigures {
  bookings: number;
  cancelled: number;
  enquiries: number;
  waitingList: number;
  careInterest: number;
  newClients: number;
  visitsDone: number;
  visitValuePence: number;
}

export interface Performance {
  now: PeriodFigures;
  before: PeriodFigures;
  heardFrom: Tally[];
  bookedVia: Tally[];
  waitingListFrom: Tally[];
}

/** The same keys and wording as the main site's booking form. */
const HEARD_FROM: Record<string, string> = {
  google: "Google search or Maps",
  social: "Facebook, Instagram or YouTube",
  friend: "A friend or family",
  van: "Saw the van",
  club: "A club, ride or event",
  work: "Through work",
  ai: "An AI assistant, such as ChatGPT",
  other: "Somewhere else",
};

const BOOKED_VIA: Record<string, string> = {
  website: "Website",
  chat: "Website chat",
  phone: "Phone",
  fleet: "Fleet dashboard",
  reminder: "Service reminder",
};

/** The same sum as the main admin's `jobTotal`. */
export const visitValue = (j: JobData): number =>
  (j.labourPence ?? 0) +
  (j.callOutPence ?? 0) +
  (j.travelFeePence ?? 0) +
  (j.parts ?? []).filter((p) => p.status === "approved").reduce((sum, p) => sum + p.pence, 0);

function tally(labels: string[]): Tally[] {
  const counts = new Map<string, number>();
  labels.forEach((l) => counts.set(l, (counts.get(l) ?? 0) + 1));
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

const emailOf = (j: JobRow) => j.data.customer?.email?.trim().toLowerCase();

/** What each customer first said, because the booking form doesn't ask them again. */
function firstAnswers(jobs: JobRow[]): Map<string, string> {
  const answers = new Map<string, string>();
  for (const j of [...jobs].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const email = emailOf(j);
    if (email && j.data.heardFrom && !answers.has(email)) answers.set(email, j.data.heardFrom);
  }
  return answers;
}

const isWaitingList = (r: IntakeRow) => r.kind === "care_interest" && r.payload?.list === "opening";

export function summarise(
  rows: { jobs: JobRow[]; intake: IntakeRow[]; clients: Array<{ created_at: string }> },
  days: number,
  now: Date = new Date()
): Performance {
  const window = (end: number) => {
    const start = end - days * DAY_MS;
    const within = (r: { created_at: string }) => {
      const at = Date.parse(r.created_at);
      return at > start && at <= end;
    };
    const firstDay = ukDate(new Date(start));
    const lastDay = ukDate(new Date(end));
    const jobs = rows.jobs.filter(within);
    const intake = rows.intake.filter(within);
    const booked = jobs.filter((j) => j.data.status !== "cancelled");
    const done = rows.jobs.filter((j) => j.data.status === "done" && j.data.date > firstDay && j.data.date <= lastDay);
    const waiting = intake.filter(isWaitingList);
    const figures: PeriodFigures = {
      bookings: booked.length,
      cancelled: jobs.length - booked.length,
      enquiries: intake.filter((r) => r.kind === "enquiry").length,
      waitingList: waiting.length,
      careInterest: intake.filter((r) => r.kind === "care_interest").length - waiting.length,
      newClients: rows.clients.filter(within).length,
      visitsDone: done.length,
      visitValuePence: done.reduce((sum, j) => sum + visitValue(j.data), 0),
    };
    return { figures, booked, waiting };
  };

  const end = now.getTime();
  const current = window(end);
  const answers = firstAnswers(rows.jobs);
  const heard = (j: JobRow) => {
    const said = j.data.heardFrom ?? answers.get(emailOf(j) ?? "");
    return said ? (HEARD_FROM[said] ?? "Somewhere else") : "Didn't say";
  };
  return {
    now: current.figures,
    before: window(end - days * DAY_MS).figures,
    heardFrom: tally(current.booked.map(heard)),
    bookedVia: tally(current.booked.map((j) => BOOKED_VIA[j.data.source ?? ""] ?? "Not recorded")),
    waitingListFrom: tally(current.waiting.map((r) => (typeof r.payload?.source === "string" && r.payload.source) || "Not known")),
  };
}

const PAGE = 1000;

/** Reads every matching row, a page at a time, because the database returns at most 1,000 at once. */
async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`Couldn't read the Avorria records: ${error.message}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

export async function getPerformance(
  days: number,
  now: Date = new Date(),
  db: SupabaseClient = createSupabaseAdminClient()
): Promise<Performance> {
  const since = new Date(now.getTime() - 2 * days * DAY_MS).toISOString();
  const [jobs, intake, clients] = await Promise.all([
    // Every visit, because one finished this week may have been booked long ago.
    readAll<JobRow>((a, b) =>
      db.from("control_records").select("id, created_at, data").eq("collection", "jobs").order("id").range(a, b)
    ),
    readAll<IntakeRow>((a, b) =>
      db.from("intake_requests").select("id, created_at, kind, payload").gte("created_at", since).order("id").range(a, b)
    ),
    readAll<{ created_at: string }>((a, b) =>
      db.from("control_records").select("id, created_at").eq("collection", "clients").gte("created_at", since).order("id").range(a, b)
    ),
  ]);
  return summarise({ jobs, intake, clients }, days, now);
}
