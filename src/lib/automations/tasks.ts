import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchText } from "@/lib/automations/fetch-text";
import { parseFeed } from "@/lib/automations/feed";
import { notify } from "@/lib/automations/notify";
import { pageText, sha256, textChange } from "@/lib/automations/page-text";
import { DAY_MS, showDate, ukDate } from "@/lib/dates";
import { gbp } from "@/lib/gbp";
import { collectGoogle } from "@/lib/google/connection";
import { getPerformance, type PeriodFigures } from "@/lib/marketing/performance";
import { morganTask } from "@/lib/morgan/review";

export interface TaskResult {
  done: number;
  /** What to tell the owner. */
  message: string;
  /** Things that couldn't be checked, in words. */
  problems: string[];
  /** Where to carry on from. Null means it has been through everything. */
  cursor: string | null;
}

export type Task = (db: SupabaseClient, cursor: string | null, now: Date) => Promise<TaskResult>;

const must = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message);
  return data;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong.");

/** Cloudflare allows a limited number of requests in one go, so work is done in batches. */
const PAGES_AT_ONCE = 5;
const FEEDS_AT_ONCE = 6;

interface WatchedPage {
  id: string;
  competitor_id: string;
  url: string;
}

async function checkPage(db: SupabaseClient, page: WatchedPage, competitor: string, now: Date): Promise<boolean> {
  const text = pageText(await fetchText(page.url));
  if (text.length < 40) throw new Error("There were no words to read. The page may need a browser to load.");
  const hash = sha256(text);

  const last = must(
    await db
      .from("marketing_competitor_snapshots")
      .select("content_hash, normalised_text")
      .eq("domain_id", page.id)
      .order("fetched_at", { ascending: false })
      .limit(1)
  ) as Array<{ content_hash: string; normalised_text: string }>;
  if (last[0]?.content_hash === hash) return false;

  const change = last[0] ? textChange(last[0].normalised_text, text) : null;
  const changed = Boolean(change && change.added.length + change.removed.length > 0);
  if (change && changed) {
    // Saved before the new copy, so a failure here is picked up again next time rather than lost.
    must(
      await db.from("marketing_competitor_changes").insert({
        competitor_id: page.competitor_id,
        domain_id: page.id,
        change_category: "page_text",
        previous_observation: change.removed.join("\n").slice(0, 3000) || null,
        new_observation: change.added.join("\n").slice(0, 3000) || "Some words were removed.",
        source_url: page.url,
        evidence: { added: change.added.length, removed: change.removed.length },
      })
    );
    await notify(db, {
      title: `${competitor} changed a page`,
      body: `${plural(change.added.length, "line")} added, ${change.removed.length} removed.`,
      category: "competitor",
      dedupe_key: `page:${page.id}:${hash}:${ukDate(now)}`,
      source_url: page.url,
      action_url: "/intelligence",
    });
  }
  must(
    await db.from("marketing_competitor_snapshots").insert({
      competitor_id: page.competitor_id,
      domain_id: page.id,
      content_hash: hash,
      normalised_text: text,
      http_status: 200,
      fetched_at: now.toISOString(),
    })
  );
  return changed;
}

const checkCompetitorPages: Task = async (db, cursor, now) => {
  const watched = must(
    await db.from("marketing_competitors").select("id, name").eq("monitoring_active", true).is("archived_at", null)
  ) as Array<{ id: string; name: string }>;
  const names = new Map(watched.map((c) => [c.id, c.name]));

  let query = db.from("marketing_competitor_domains").select("id, competitor_id, url").eq("monitoring_active", true).order("id");
  if (cursor) query = query.gt("id", cursor);
  const all = (must(await query) as WatchedPage[]).filter((p) => names.has(p.competitor_id));
  const batch = all.slice(0, PAGES_AT_ONCE);
  if (batch.length === 0) {
    return { done: 0, message: cursor ? "Every page has been checked." : "There are no pages to watch yet. Add some under Competitors.", problems: [], cursor: null };
  }

  const problems: string[] = [];
  let changes = 0;
  await Promise.all(
    batch.map(async (page) => {
      let problem: string | null = null;
      try {
        if (await checkPage(db, page, names.get(page.competitor_id) ?? "A competitor", now)) changes++;
      } catch (err) {
        problem = messageOf(err);
        problems.push(`${page.url}: ${problem}`);
      }
      must(
        await db.from("marketing_competitor_domains").update({ last_checked_at: now.toISOString(), last_error: problem }).eq("id", page.id)
      );
    })
  );
  const checked = batch.length - problems.length;
  return {
    done: checked,
    message: `Checked ${plural(checked, "page")}. ${changes === 0 ? "Nothing has changed." : `${plural(changes, "page has", "pages have")} changed.`}`,
    problems,
    cursor: all.length > batch.length ? batch[batch.length - 1].id : null,
  };
};

interface Source {
  id: string;
  name: string;
  rss_url: string;
  monitoring_category: string;
}

async function collectFeed(db: SupabaseClient, source: Source, now: Date): Promise<number> {
  const items = parseFeed(await fetchText(source.rss_url));
  if (!items) throw new Error("That address isn't an RSS feed.");
  if (items.length === 0) return 0;

  const rows = items.map((i) => ({
    source_id: source.id,
    headline: i.title,
    canonical_url: i.url,
    content_fingerprint: sha256(i.url),
    category: source.monitoring_category,
    published_at: i.publishedAt,
    discovered_at: now.toISOString(),
    extracted_summary: i.summary || null,
  }));
  const known = must(
    await db.from("marketing_articles").select("content_fingerprint").in("content_fingerprint", rows.map((r) => r.content_fingerprint))
  ) as Array<{ content_fingerprint: string }>;
  const seen = new Set(known.map((k) => k.content_fingerprint));
  const fresh = rows.filter((r) => !seen.has(r.content_fingerprint));
  if (fresh.length > 0) must(await db.from("marketing_articles").insert(fresh));
  return fresh.length;
}

const collectNews: Task = async (db, cursor, now) => {
  let query = db.from("marketing_sources").select("id, name, rss_url, monitoring_category").eq("enabled", true).eq("source_type", "rss").order("id");
  if (cursor) query = query.gt("id", cursor);
  const all = must(await query) as Source[];
  const batch = all.slice(0, FEEDS_AT_ONCE);
  if (batch.length === 0) {
    return { done: 0, message: cursor ? "Every feed has been read." : "There are no news feeds yet. Add some under Industry.", problems: [], cursor: null };
  }

  const problems: string[] = [];
  let added = 0;
  // One at a time, so two feeds carrying the same article can't both save it.
  for (const source of batch) {
    let problem: string | null = null;
    try {
      added += await collectFeed(db, source, now);
    } catch (err) {
      problem = messageOf(err);
      problems.push(`${source.name}: ${problem}`);
    }
    must(
      await db
        .from("marketing_sources")
        .update(problem ? { last_error: problem } : { last_error: null, last_success_at: now.toISOString() })
        .eq("id", source.id)
    );
  }
  const read = batch.length - problems.length;
  return {
    done: read,
    message: `Read ${plural(read, "feed")} and found ${plural(added, "new article")}.`,
    problems,
    cursor: all.length > batch.length ? batch[batch.length - 1].id : null,
  };
};

const WEEK = 7;

const line = (label: string, pick: (f: PeriodFigures) => number, now: PeriodFigures, before: PeriodFigures, show: (n: number) => string = String) =>
  `${label}: ${show(pick(now))} (${show(pick(before))} the week before)`;

const performanceReport: Task = async (db, _cursor, now) => {
  const p = await getPerformance(WEEK, now, db);
  const top = p.heardFrom.filter((t) => t.label !== "Didn't say").slice(0, 3);
  const summary = [
    line("Bookings", (f) => f.bookings, p.now, p.before),
    line("Enquiries", (f) => f.enquiries, p.now, p.before),
    line("Waiting list sign-ups", (f) => f.waitingList, p.now, p.before),
    line("Visits finished", (f) => f.visitsDone, p.now, p.before),
    line("Value of finished visits", (f) => f.visitValuePence, p.now, p.before, gbp),
    `How people heard of us: ${top.length > 0 ? top.map((t) => `${t.label} (${t.count})`).join(", ") : "nobody has said yet"}`,
  ].join("\n");
  await saveReport(db, now, { type: "weekly_performance", title: "Marketing week", summary, evidence: { ...p } });
  return { done: 1, message: "The weekly report is ready in Updates.", problems: [], cursor: null };
};

const competitorReport: Task = async (db, _cursor, now) => {
  const since = new Date(now.getTime() - WEEK * DAY_MS).toISOString();
  const [changeRes, competitorRes] = await Promise.all([
    db.from("marketing_competitor_changes").select("competitor_id, source_url").gte("detected_at", since),
    db.from("marketing_competitors").select("id, name"),
  ]);
  const changes = must(changeRes) as Array<{ competitor_id: string; source_url: string }>;
  const names = new Map((must(competitorRes) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name]));
  const pages = new Map<string, { who: string; count: number }>();
  changes.forEach((c) => {
    const seen = pages.get(c.source_url);
    pages.set(c.source_url, { who: names.get(c.competitor_id) ?? "Removed competitor", count: (seen?.count ?? 0) + 1 });
  });
  const summary =
    changes.length === 0
      ? "None of the pages you watch changed this week."
      : [...pages].map(([url, p]) => `${p.who}: ${url} changed ${p.count === 1 ? "once" : `${p.count} times`}`).join("\n");
  await saveReport(db, now, { type: "weekly_competitors", title: "Competitor week", summary, evidence: { changes: changes.length } });
  return { done: 1, message: "The competitor report is ready in Updates.", problems: [], cursor: null };
};

async function saveReport(db: SupabaseClient, now: Date, r: { type: string; title: string; summary: string; evidence: Record<string, unknown> }) {
  const end = ukDate(now);
  const start = ukDate(new Date(now.getTime() - WEEK * DAY_MS));
  // Running it again on the same day replaces that day's report.
  must(await db.from("marketing_reports").delete().eq("report_type", r.type).eq("period_end", end));
  must(
    await db.from("marketing_reports").insert({
      title: `${r.title} to ${showDate(end)}`,
      report_type: r.type,
      period_start: start,
      period_end: end,
      summary_markdown: r.summary,
      evidence: r.evidence,
    })
  );
  await notify(db, {
    title: `${r.title} to ${showDate(end)}`,
    body: r.summary.slice(0, 1000),
    category: "report",
    dedupe_key: `${r.type}:${end}`,
    action_url: "/intelligence",
  });
}

export interface TaskInfo {
  run: Task;
  name: string;
  about: string;
  /** The account it can't work without. */
  needs?: "openai" | "google";
}

export const GOOGLE_TASK = "keyword-ranking-updates";
export const MORGAN_DAILY = "daily-morgan-briefing";

/** The automations this app can really carry out. The database lists more, which need outside accounts. */
export const TASKS: Record<string, TaskInfo> = {
  [MORGAN_DAILY]: {
    run: morganTask("daily"),
    name: "Morgan's morning review",
    about: "Morgan checks everything, tells you what matters and suggests what to do.",
    needs: "openai",
  },
  "weekly-keyword-discovery": {
    run: morganTask("keywords"),
    name: "Morgan's search ideas",
    about: "Morgan looks for Google searches you could win.",
    needs: "openai",
  },
  "event-calendar-monitoring": {
    run: morganTask("events"),
    name: "Morgan's event search",
    about: "Morgan looks for cycling events near you that aren't on your list.",
    needs: "openai",
  },
  "monthly-market-opportunity": {
    run: morganTask("business"),
    name: "Morgan's new business search",
    about: "Morgan looks for employers, fleets, bike parks and brands to work with.",
    needs: "openai",
  },
  [GOOGLE_TASK]: {
    run: collectGoogle,
    name: "Collect Google figures",
    about: "Brings in your searches and website visits, and updates your keyword positions.",
    needs: "google",
  },
  "competitor-website-monitoring": {
    run: checkCompetitorPages,
    name: "Watch competitor pages",
    about: "Reads the pages you chose and tells you which words changed.",
  },
  "industry-news-collection": {
    run: collectNews,
    name: "Collect industry news",
    about: "Reads your news feeds and saves new articles.",
  },
  "weekly-marketing-performance": {
    run: performanceReport,
    name: "Weekly marketing report",
    about: "Compares bookings, enquiries and visits with the week before.",
  },
  "weekly-competitive-intelligence": {
    run: competitorReport,
    name: "Weekly competitor report",
    about: "Lists every page that changed that week.",
  },
};
