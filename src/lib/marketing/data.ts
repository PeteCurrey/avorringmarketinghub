import { cache } from "react";
import type { Period } from "@/lib/marketing/performance";
import { isPeriod } from "@/lib/marketing/performance";
import type { RecordKind } from "@/lib/marketing/records";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/supabase/env";

/** Call these only after requireOwner(): they read with the service role. */

export type Row = Record<string, unknown> & { id: string };

export const TABLE: Record<RecordKind, string> = {
  competitors: "marketing_competitors",
  keywords: "marketing_keywords",
  sources: "marketing_sources",
  events: "marketing_events",
  campaigns: "marketing_campaigns",
  opportunities: "marketing_opportunities",
};

/** Taking one of these off the list keeps its row. The others are deleted. */
export const KEPT_WHEN_REMOVED: ReadonlySet<RecordKind> = new Set(["competitors", "events", "campaigns", "opportunities"]);

function read<T>({ data, error }: { data: unknown; error: { message: string } | null }): T {
  if (error) throw new Error(`Couldn't read the marketing records: ${error.message}`);
  return data as T;
}

const count = ({ count: n, error }: { count: number | null; error: { message: string } | null }): number => {
  if (error) throw new Error(`Couldn't count the marketing records: ${error.message}`);
  return n ?? 0;
};

export interface HubState {
  ready: boolean;
  /** The owner's usual period. */
  period: Period;
  unreadAlerts: number;
}

/** Whether the marketing tables exist, and what every page needs. */
export const getHubState = cache(async (): Promise<HubState> => {
  const notReady: HubState = { ready: false, period: "30d", unreadAlerts: 0 };
  if (!isSupabaseAdminConfigured()) return notReady;
  const db = createSupabaseAdminClient();
  const [settings, unread] = await Promise.all([
    db.from("marketing_settings").select("default_reporting_period").eq("singleton_key", "default").maybeSingle(),
    db.from("marketing_notifications").select("id", { count: "exact", head: true }).is("read_at", null).is("archived_at", null),
  ]);
  if (settings.error) return notReady;
  const saved = settings.data?.default_reporting_period;
  return { ready: true, period: isPeriod(saved) ? saved : "30d", unreadAlerts: unread.count ?? 0 };
});

const ORDER: Record<RecordKind, string> = {
  competitors: "name",
  keywords: "keyword",
  sources: "name",
  events: "start_date",
  campaigns: "created_at",
  opportunities: "created_at",
};

export async function listRecords(kind: RecordKind): Promise<Row[]> {
  let query = createSupabaseAdminClient().from(TABLE[kind]).select("*").order(ORDER[kind]);
  if (kind !== "sources") query = query.is("archived_at", null);
  return read<Row[]>(await query);
}

export interface WatchedPage {
  id: string;
  competitor_id: string;
  url: string;
  last_checked_at: string | null;
  last_error: string | null;
}

export const listWatchedPages = async (): Promise<WatchedPage[]> =>
  read(
    await createSupabaseAdminClient()
      .from("marketing_competitor_domains")
      .select("id, competitor_id, url, last_checked_at, last_error")
      .order("url")
  );

export interface Article {
  id: string;
  headline: string;
  canonical_url: string;
  category: string;
  published_at: string | null;
  discovered_at: string;
  extracted_summary: string | null;
}

export const listArticles = async (limit: number): Promise<Article[]> =>
  read(
    await createSupabaseAdminClient()
      .from("marketing_articles")
      .select("id, headline, canonical_url, category, published_at, discovered_at, extracted_summary")
      .order("discovered_at", { ascending: false })
      .limit(limit)
  );

export interface PageChange {
  id: string;
  competitor_id: string;
  previous_observation: string | null;
  new_observation: string;
  source_url: string;
  detected_at: string;
}

export const listChanges = async (limit: number): Promise<PageChange[]> =>
  read(
    await createSupabaseAdminClient()
      .from("marketing_competitor_changes")
      .select("id, competitor_id, previous_observation, new_observation, source_url, detected_at")
      .order("detected_at", { ascending: false })
      .limit(limit)
  );

export interface Report {
  id: string;
  title: string;
  summary_markdown: string;
  created_at: string;
}

export const listReports = async (limit: number): Promise<Report[]> =>
  read(
    await createSupabaseAdminClient()
      .from("marketing_reports")
      .select("id, title, summary_markdown, created_at")
      .order("created_at", { ascending: false })
      .limit(limit)
  );

export const listReportsOf = async (types: string[], limit: number): Promise<Report[]> =>
  read(
    await createSupabaseAdminClient()
      .from("marketing_reports")
      .select("id, title, summary_markdown, created_at")
      .in("report_type", types)
      .order("created_at", { ascending: false })
      .limit(limit)
  );

export interface Alert {
  id: string;
  title: string;
  body: string;
  source_url: string | null;
  created_at: string;
}

export const listUnreadAlerts = async (limit: number): Promise<Alert[]> =>
  read(
    await createSupabaseAdminClient()
      .from("marketing_notifications")
      .select("id, title, body, source_url, created_at")
      .is("read_at", null)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(limit)
  );

export interface Automation {
  slug: string;
  name: string;
  cron_expression: string | null;
  enabled: boolean;
  last_run_at: string | null;
  next_run_at: string | null;
  last_status: string | null;
  last_error: string | null;
}

export const listAutomations = async (): Promise<Automation[]> =>
  read(
    await createSupabaseAdminClient()
      .from("marketing_automations")
      .select("slug, name, cron_expression, enabled, last_run_at, next_run_at, last_status, last_error")
      .order("name")
  );

/** Every competitor's name, including ones taken off the list, for labelling old changes. */
export async function competitorNames(): Promise<Map<string, string>> {
  const rows = read<Array<{ id: string; name: string }>>(
    await createSupabaseAdminClient().from("marketing_competitors").select("id, name")
  );
  return new Map(rows.map((r) => [r.id, r.name]));
}

export const countOpenEnquiries = async (): Promise<number> =>
  count(
    await createSupabaseAdminClient()
      .from("intake_requests")
      .select("id", { count: "exact", head: true })
      .eq("kind", "enquiry")
      .eq("status", "new")
  );
