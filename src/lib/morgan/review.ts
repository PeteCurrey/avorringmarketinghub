import type { SupabaseClient } from "@supabase/supabase-js";
import { notify } from "@/lib/automations/notify";
import type { Task } from "@/lib/automations/tasks";
import { showDate, ukDate } from "@/lib/dates";
import { askMorgan } from "@/lib/morgan/agent";

const SECONDS = 240;
const ESTIMATE_PENCE = 60;

const FINISH = `When you've finished, write the note the owner will read. Its first line is the single most important thing, in under 15 words. Then no more than 120 words: what changed, what it means and what to do first. Mention what you saved as a suggestion, but don't repeat it. If nothing much has happened, say so in a sentence and stop.`;

export const REVIEWS = {
  daily: {
    type: "daily_briefing",
    title: "Morgan's morning review",
    ask: `Do this morning's marketing review. Check our figures for the last 7 days, Google searches and visits, what competitors changed, industry news, events coming up, campaigns, opportunities whose next step is due, and what the owner decided about your past suggestions. Search the web only if something needs following up. Save up to three suggestions, and only if they beat what's already waiting. None is fine.`,
  },
  keywords: {
    type: "keyword_ideas",
    title: "Morgan's search ideas",
    ask: `Find new Google searches we should be found for. Use our Search Console figures, our keyword list, our website and what competitors' pages are about, and look at real search results. Look for searches with nobody good answering them locally, searches where we appear low down, and pages we don't have. Save up to four suggestions: new keywords, or a page to write or improve with the words drafted.`,
  },
  events: {
    type: "event_search",
    title: "Morgan's event search",
    ask: `Search the web for cycling events, sportives, races, demo days, club rides and trade shows within about 40 miles of Chesterfield in the next four months that aren't on our events list. Check each date on the organiser's own page. Save up to four of the best as event suggestions, saying what we'd offer there.`,
  },
  business: {
    type: "monthly_opportunity",
    title: "Morgan's new business search",
    ask: `Look for new business beyond single customers: local employers, bike fleets and hire schemes, bike parks and trail centres, clubs, schools, insurers, Cycle to Work providers, and bike or parts brands growing in the UK that need a service partner. Check what's already in our opportunities. Save up to three of the strongest as opportunity suggestions, with real evidence for each and a first email drafted.`,
  },
} as const;

async function saveReport(db: SupabaseClient, now: Date, review: { type: string; title: string }, text: string, saved: number) {
  const day = ukDate(now);
  // Running it again on the same day replaces that day's note.
  const removed = await db.from("marketing_reports").delete().eq("report_type", review.type).eq("period_end", day);
  if (removed.error) throw new Error(removed.error.message);
  const { error } = await db.from("marketing_reports").insert({
    title: `${review.title}, ${showDate(day)}`,
    report_type: review.type,
    period_start: day,
    period_end: day,
    summary_markdown: text,
    evidence: { suggestions: saved },
  });
  if (error) throw new Error(error.message);
}

const plainLinks = (text: string) => text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");

export const MORGAN_REPORTS = Object.values(REVIEWS).map((r) => r.type);

export const morganTask =
  (key: keyof typeof REVIEWS): Task =>
  async (db, _cursor, now) => {
    const review = REVIEWS[key];
    const { text, saved } = await askMorgan(db, {
      area: review.type,
      messages: [{ role: "user", content: `${review.ask}\n\n${FINISH}` }],
      ownerName: null,
      estimatePence: ESTIMATE_PENCE,
      seconds: SECONDS,
    });
    await saveReport(db, now, review, text, saved.length);
    await notify(db, {
      title: plainLinks(text.split("\n")[0]).slice(0, 200),
      body: `${review.title}${saved.length > 0 ? `, with ${saved.length} ${saved.length === 1 ? "suggestion" : "suggestions"} for you` : ""}.`,
      category: "morgan",
      dedupe_key: `${review.type}:${ukDate(now)}`,
      action_url: "/morgan",
    });
    return { done: 1, message: `Morgan has finished${saved.length > 0 ? ` and saved ${saved.length} ${saved.length === 1 ? "suggestion" : "suggestions"}` : ""}.`, problems: [], cursor: null };
  };
