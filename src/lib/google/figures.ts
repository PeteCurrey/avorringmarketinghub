import { DAY_MS } from "@/lib/dates";

/** What Google knows about the website. Every figure here is Google's own. */

const TIMEOUT_MS = 20_000;
const DAYS = 28;

export interface SearchTotals {
  clicks: number;
  shown: number;
  /** The average place in Google's results. Null when it was never shown. */
  position: number | null;
}

export interface SearchRow extends SearchTotals {
  text: string;
}

export interface SearchFigures {
  from: string;
  to: string;
  now: SearchTotals;
  before: SearchTotals;
  searches: SearchRow[];
  pages: SearchRow[];
}

export interface VisitTotals {
  visits: number;
  people: number;
}

export interface VisitFigures {
  from: string;
  to: string;
  now: VisitTotals;
  before: VisitTotals;
  channels: Array<{ label: string; count: number }>;
  pages: Array<{ label: string; count: number }>;
}

export interface Choice {
  id: string;
  name: string;
}

interface GoogleError {
  error?: { message?: string; status?: string; details?: Array<{ reason?: string; metadata?: { serviceTitle?: string } }> };
}

async function ask<T>(accessToken: string, service: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { authorization: `Bearer ${accessToken}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(`${service} didn't answer. Try again in a moment.`);
  }
  const reply = (await res.json().catch(() => ({}))) as T & GoogleError;
  if (res.ok) return reply;
  const off = reply.error?.details?.some((d) => d.reason === "SERVICE_DISABLED") || /has not been used in project|is disabled/i.test(reply.error?.message ?? "");
  if (off) throw new Error(`Switch on the ${service} in your Google project, wait five minutes, then check again.`);
  if (res.status === 403) throw new Error(`This Google account can't see that in the ${service}.`);
  if (res.status === 429) throw new Error(`The ${service} is busy. Try again later.`);
  throw new Error(`The ${service} answered with an error (${res.status}).`);
}

const SEARCH = "Google Search Console API";
const ADMIN = "Google Analytics Admin API";
const DATA = "Google Analytics Data API";

export async function listSites(accessToken: string): Promise<Choice[]> {
  const { siteEntry = [] } = await ask<{ siteEntry?: Array<{ siteUrl: string; permissionLevel: string }> }>(accessToken, SEARCH, "https://www.googleapis.com/webmasters/v3/sites");
  return siteEntry
    .filter((s) => s.permissionLevel !== "siteUnverifiedUser")
    .map((s) => ({ id: s.siteUrl, name: s.siteUrl.startsWith("sc-domain:") ? `${s.siteUrl.slice(10)} (whole domain)` : s.siteUrl }));
}

export async function listProperties(accessToken: string): Promise<Choice[]> {
  const { accountSummaries = [] } = await ask<{ accountSummaries?: Array<{ displayName?: string; propertySummaries?: Array<{ property: string; displayName?: string }> }> }>(
    accessToken,
    ADMIN,
    "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200"
  );
  return accountSummaries.flatMap((a) => (a.propertySummaries ?? []).map((p) => ({ id: p.property, name: [p.displayName, a.displayName].filter(Boolean).join(", ") || p.property })));
}

interface SearchReply {
  rows?: Array<{ keys?: string[]; clicks: number; impressions: number; position: number }>;
}

const place = (n: number) => Math.round(n * 10) / 10;
const day = (d: Date) => d.toISOString().slice(0, 10);

export interface SearchResult {
  figures: SearchFigures;
  /** Every search Google returned, for matching against the keyword list. Too long to save. */
  positions: Map<string, number>;
}

/** The last 28 days Google has finished counting. It runs about three days behind. */
export async function getSearch(accessToken: string, site: string, now: Date): Promise<SearchResult> {
  const back = (days: number) => day(new Date(now.getTime() - days * DAY_MS));
  const [from, to] = [back(DAYS + 2), back(3)];
  const query = (startDate: string, endDate: string, dimension?: string, rowLimit = 1) =>
    ask<SearchReply>(accessToken, SEARCH, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
      startDate,
      endDate,
      rowLimit,
      ...(dimension ? { dimensions: [dimension] } : {}),
    });
  const [current, previous, searches, pages] = await Promise.all([
    query(from, to),
    query(back(2 * DAYS + 2), back(DAYS + 3)),
    query(from, to, "query", 5000),
    query(from, to, "page", 20),
  ]);
  const totals = ({ rows }: SearchReply): SearchTotals =>
    rows?.[0] ? { clicks: rows[0].clicks, shown: rows[0].impressions, position: place(rows[0].position) } : { clicks: 0, shown: 0, position: null };
  const list = ({ rows = [] }: SearchReply): SearchRow[] => rows.map((r) => ({ text: r.keys?.[0] ?? "", clicks: r.clicks, shown: r.impressions, position: place(r.position) }));
  const all = list(searches);
  return {
    figures: { from, to, now: totals(current), before: totals(previous), searches: [...all].sort((a, b) => b.clicks - a.clicks || b.shown - a.shown).slice(0, 50), pages: list(pages) },
    positions: new Map(all.map((r) => [r.text.toLowerCase(), r.position ?? 0])),
  };
}

interface ReportReply {
  rows?: Array<{ dimensionValues?: Array<{ value: string }>; metricValues: Array<{ value: string }> }>;
}

export async function getVisits(accessToken: string, property: string, now: Date): Promise<VisitFigures> {
  const back = (days: number) => day(new Date(now.getTime() - days * DAY_MS));
  const current = { startDate: back(DAYS), endDate: back(1) };
  const previous = { startDate: back(2 * DAYS), endDate: back(DAYS + 1) };
  const report = (dates: { startDate: string; endDate: string }, metrics: string[], dimension?: string) =>
    ask<ReportReply>(accessToken, DATA, `https://analyticsdata.googleapis.com/v1beta/${property}:runReport`, {
      dateRanges: [dates],
      metrics: metrics.map((name) => ({ name })),
      ...(dimension ? { dimensions: [{ name: dimension }], orderBys: [{ metric: { metricName: metrics[0] }, desc: true }], limit: 15 } : {}),
    });
  const [a, b, channels, pages] = await Promise.all([
    report(current, ["sessions", "totalUsers"]),
    report(previous, ["sessions", "totalUsers"]),
    report(current, ["sessions"], "sessionDefaultChannelGroup"),
    report(current, ["screenPageViews"], "pagePath"),
  ]);
  const totals = ({ rows }: ReportReply): VisitTotals => ({ visits: Number(rows?.[0]?.metricValues[0]?.value ?? 0), people: Number(rows?.[0]?.metricValues[1]?.value ?? 0) });
  const list = ({ rows = [] }: ReportReply) => rows.map((r) => ({ label: r.dimensionValues?.[0]?.value ?? "Not known", count: Number(r.metricValues[0]?.value ?? 0) }));
  return { from: current.startDate, to: current.endDate, now: totals(a), before: totals(b), channels: list(channels), pages: list(pages) };
}
