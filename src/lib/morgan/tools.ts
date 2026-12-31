import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import type { AiSettings } from "@/lib/ai/openai";
import { fetchText } from "@/lib/automations/fetch-text";
import { pageText } from "@/lib/automations/page-text";
import { getGoogle, type PartState } from "@/lib/google/connection";
import { competitorNames, listArticles, listChanges, listRecords, listWatchedPages, type Row } from "@/lib/marketing/data";
import { getPerformance } from "@/lib/marketing/performance";
import { FIELDS, type RecordKind } from "@/lib/marketing/records";
import { listSuggestions, saveSuggestion, suggestionHelp, suggestionSchema } from "@/lib/morgan/suggestions";

export interface MorganTool {
  name: string;
  description: string;
  schema: z.ZodType;
  /** Shown while it runs. */
  step: string;
  /** How many outside requests it makes, when it isn't one. */
  requests?: number;
  run: (input: never) => Promise<unknown>;
}

const tool = <S extends z.ZodType>(t: Omit<MorganTool, "run" | "schema"> & { schema: S; run: (input: z.infer<S>) => Promise<unknown> }) => t as unknown as MorganTool;
const nothing = z.object({});

/** The fields the owner fills in, without the empty ones. */
const brief = (kind: RecordKind) => (r: Row) =>
  Object.fromEntries(
    FIELDS[kind].flatMap((f) => {
      const v = r[f.name];
      if (v === null || v === undefined || v === "") return [];
      return [f.type === "money" ? [f.name.replace(/_pence$/, "_pounds"), Number(v) / 100] : [f.name, v]];
    })
  );

const google = (name: string, part: PartState<unknown>, connected: boolean) => {
  if (!connected || !part.allowed) return `${name} isn't connected, so there are no figures. The owner can connect it in Settings.`;
  if (!part.figures) return part.problem ?? `${name} is connected but hasn't been read yet.`;
  return { read_at: part.updatedAt, problem_last_time: part.problem ?? undefined, ...(part.figures as object) };
};

const SITE = "https://www.avorria.com";
const LONGEST_PAGE = 12_000;

export async function readOurPage(path: string): Promise<string> {
  const url = new URL(path, SITE);
  if (url.origin !== SITE || /^\/(admin|account|api|engineer|login)(\/|$)/.test(url.pathname)) return "Only public pages on www.avorria.com can be read with this.";
  const html = await fetchText(url.toString());
  const links = [...new Set([...html.matchAll(/href="(\/[a-z\d/-]*)"/g)].map((m) => m[1]))].slice(0, 60);
  return `${pageText(html).slice(0, LONGEST_PAGE)}\n\nOther pages: ${links.join(" ")}`;
}

/** Everything Morgan can look at. No customer's name, address or contact details can be reached from here. */
export function toolsFor(db: SupabaseClient, settings: AiSettings, onSaved: (id: string) => void): MorganTool[] {
  const may = (area: string) => settings.permissions[area] !== false;
  // Read once and shared, because each request counts towards Cloudflare's limit.
  let googleState: ReturnType<typeof getGoogle> | undefined;
  const readGoogle = () => (googleState ??= getGoogle(db));
  let suggestions: ReturnType<typeof listSuggestions> | undefined;
  const past = () => (suggestions ??= listSuggestions(db));
  const list = (kind: RecordKind) => async () => (await listRecords(kind)).map(brief(kind));
  return [
    may("bookings") &&
      tool({
        name: "business_figures",
        description: "Our own bookings, finished visits and their value in pence, new customers, enquiries, and how customers heard of us, for a period and the one before it.",
        schema: z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]) }),
        step: "Checking our figures",
        requests: 3,
        run: async ({ days }) => {
          const p = await getPerformance(days, new Date(), db);
          if (may("enquiries")) return p;
          const without = (t: typeof p.now) => ({ ...t, enquiries: undefined, careInterest: undefined, waitingList: undefined });
          return { ...p, now: without(p.now), before: without(p.before), waitingListFrom: undefined };
        },
      }),
    may("keywords") &&
      tool({
        name: "google_search_figures",
        description: "Google Search Console: what people searched for when our website appeared, with clicks, times shown and average position, over 28 days.",
        schema: nothing,
        step: "Checking our Google searches",
        run: async () => {
          const g = await readGoogle();
          return google("Google Search Console", g.search, g.connected);
        },
      }),
    may("keywords") &&
      tool({
        name: "website_visits",
        description: "Google Analytics: website visits, where they came from and the most viewed pages, over 28 days. It only counts visitors who accepted cookies.",
        schema: nothing,
        step: "Checking website visits",
        requests: 0,
        run: async () => {
          const g = await readGoogle();
          return google("Google Analytics", g.visits, g.connected);
        },
      }),
    may("keywords") && tool({ name: "our_keywords", description: "The searches we want to be found for, and our position for each.", schema: nothing, step: "Checking our keywords", run: list("keywords") }),
    may("competitors") &&
      tool({
        name: "our_competitors",
        description: "Every competitor we track: services, prices, strengths, weaknesses, notes and the pages we watch.",
        schema: nothing,
        step: "Looking at competitors",
        requests: 2,
        run: async () => {
          const [rows, pages] = await Promise.all([listRecords("competitors"), listWatchedPages()]);
          return rows.map((r) => ({ ...brief("competitors")(r), pages: pages.filter((p) => p.competitor_id === r.id).map((p) => p.url) }));
        },
      }),
    may("competitors") &&
      tool({
        name: "competitor_changes",
        description: "The latest changes to the words on competitors' pages.",
        schema: nothing,
        step: "Checking what competitors changed",
        requests: 2,
        run: async () => {
          const [changes, names] = await Promise.all([listChanges(20), competitorNames()]);
          return changes.map((c) => ({ competitor: names.get(c.competitor_id), when: c.detected_at, page: c.source_url, now_says: c.new_observation.slice(0, 1200), used_to_say: c.previous_observation?.slice(0, 1200) }));
        },
      }),
    may("industry") &&
      tool({
        name: "industry_news",
        description: "The latest articles from the news feeds the owner follows.",
        schema: nothing,
        step: "Reading the industry news",
        run: async () => (await listArticles(40)).map((a) => ({ headline: a.headline, url: a.canonical_url, published: a.published_at, summary: a.extracted_summary?.slice(0, 400) })),
      }),
    tool({ name: "our_events", description: "Cycling events on our list.", schema: nothing, step: "Checking events", run: list("events") }),
    tool({ name: "our_campaigns", description: "Our campaigns, planned, running and finished.", schema: nothing, step: "Checking campaigns", run: list("campaigns") }),
    tool({ name: "our_opportunities", description: "Organisations we're pursuing or considering, with stage, value and next step.", schema: nothing, step: "Checking opportunities", run: list("opportunities") }),
    tool({
      name: "past_suggestions",
      description: "What you've suggested before, and what the owner decided and said about it.",
      schema: nothing,
      step: "Checking past suggestions",
      run: async () => (await past()).slice(0, 60).map((s) => ({ title: s.title, kind: s.kind, suggested: s.createdAt.slice(0, 10), decision: s.decision, reason: s.feedback, note: s.note, done: s.done })),
    }),
    tool({
      name: "our_website",
      description: "Read a page of our public website. Useful paths: / /services /bike-service-cost /memberships /areas /business /events /journal /faq",
      schema: z.object({ path: z.string().max(200) }),
      step: "Reading our website",
      run: ({ path }) => readOurPage(path),
    }),
    tool({
      name: "suggest",
      description: suggestionHelp,
      schema: suggestionSchema,
      step: "Writing a suggestion",
      run: async (s) => {
        const all = await past();
        const saved = await saveSuggestion(db, s, all);
        all.unshift(saved);
        onSaved(saved.id);
        return "Saved. It's waiting for the owner to approve or turn down.";
      },
    }),
  ].filter((t) => t !== false);
}
