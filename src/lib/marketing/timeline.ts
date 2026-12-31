import { competitorNames, listArticles, listChanges, listReports } from "@/lib/marketing/data";

export interface TimelineEntry {
  id: string;
  at: string;
  kind: "Competitor" | "News" | "Report";
  title: string;
  url?: string;
  text?: string;
  /** What a competitor's page used to say. */
  removed?: string;
}

/** Everything the automations have found, newest first. */
export async function getTimeline(limit: number): Promise<TimelineEntry[]> {
  const [changes, articles, reports, names] = await Promise.all([listChanges(limit), listArticles(limit), listReports(limit), competitorNames()]);
  const entries: TimelineEntry[] = [
    ...changes.map((c) => ({
      id: c.id,
      at: c.detected_at,
      kind: "Competitor" as const,
      title: `${names.get(c.competitor_id) ?? "A competitor"} changed a page`,
      url: c.source_url,
      text: c.new_observation,
      removed: c.previous_observation ?? undefined,
    })),
    ...articles.map((a) => ({
      id: a.id,
      at: a.discovered_at,
      kind: "News" as const,
      title: a.headline,
      url: a.canonical_url,
      text: a.extracted_summary ?? undefined,
    })),
    ...reports.map((r) => ({ id: r.id, at: r.created_at, kind: "Report" as const, title: r.title, text: r.summary_markdown })),
  ];
  return entries.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
