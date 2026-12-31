import Link from "next/link";
import { Figure } from "@/components/hub/Figures";
import { MorganAvatar } from "@/components/hub/MorganAvatar";
import { PeriodLinks } from "@/components/hub/PeriodLinks";
import { Timeline } from "@/components/hub/Timeline";
import { Words } from "@/components/hub/Words";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { DAY_MS, showDate, showDateTime, ukDate } from "@/lib/dates";
import { gbp } from "@/lib/gbp";
import { countOpenEnquiries, getHubState, listAutomations, listRecords, listReportsOf, listWatchedPages } from "@/lib/marketing/data";
import { getPerformance, isPeriod, PERIODS } from "@/lib/marketing/performance";
import { OPEN_OPPORTUNITY } from "@/lib/marketing/records";
import { getTimeline } from "@/lib/marketing/timeline";
import { MORGAN_REPORTS } from "@/lib/morgan/review";
import { listSuggestions } from "@/lib/morgan/suggestions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function greeting(name: string): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const part = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return `${part}, ${name.split(" ")[0]}`;
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const owner = await requireOwner();
  const [{ range }, hub] = await Promise.all([searchParams, getHubState()]);
  const period = isPeriod(range) ? range : hub.period;

  const [performance, openEnquiries, competitors, watched, keywords, sources, events, opportunities, automations, timeline, reviews, suggestions] = await Promise.all([
    getPerformance(PERIODS[period]),
    countOpenEnquiries(),
    listRecords("competitors"),
    listWatchedPages(),
    listRecords("keywords"),
    listRecords("sources"),
    listRecords("events"),
    listRecords("opportunities"),
    listAutomations(),
    getTimeline(5),
    listReportsOf(MORGAN_REPORTS, 1),
    listSuggestions(createSupabaseAdminClient()),
  ]);

  const today = ukDate();
  const upcoming = events.filter((e) => String(e.end_date ?? e.start_date) >= today && e.status !== "cancelled");
  const open = opportunities.filter((o) => OPEN_OPPORTUNITY.includes(String(o.status)));
  const overdue = open.filter((o) => typeof o.next_follow_up_date === "string" && o.next_follow_up_date <= today);
  const failed = automations.filter((a) => a.enabled && a.last_status === "failed");
  const soon = upcoming.filter((e) => String(e.start_date) <= ukDate(new Date(Date.now() + 14 * DAY_MS)));

  const review = reviews[0];
  const waiting = suggestions.filter((x) => x.decision === "pending").length;
  const todo = suggestions.filter((x) => x.decision === "approved" && !x.done).length;

  const attention = [
    hub.unreadAlerts > 0 && { text: `${plural(hub.unreadAlerts, "unread alert")}`, href: "/intelligence", action: "Read" },
    openEnquiries > 0 && {
      text: `${plural(openEnquiries, "enquiry hasn't", "enquiries haven't")} been answered`,
      href: "https://www.avorria.com/admin",
      action: "Open the main admin",
    },
    overdue.length > 0 && { text: `Follow up with ${overdue.map((o) => o.organisation).slice(0, 3).join(", ")}`, href: "/opportunities", action: "See" },
    soon.length > 0 && { text: `${plural(soon.length, "event starts", "events start")} in the next two weeks`, href: "/industry#events", action: "See" },
    ...failed.map((a) => ({ text: `"${a.name}" didn't work last time`, href: "/settings", action: "See why" })),
  ].filter((x) => x !== false);

  const watching = [
    { label: "Competitors", value: competitors.length, href: "/competitors" },
    { label: "Pages watched", value: watched.filter((w) => competitors.some((c) => c.id === w.competitor_id && c.monitoring_active)).length, href: "/competitors" },
    { label: "Keywords", value: keywords.length, href: "/search" },
    { label: "News feeds", value: sources.filter((s) => s.enabled).length, href: "/industry" },
    { label: "Events coming up", value: upcoming.length, href: "/industry#events" },
    { label: "Open opportunities", value: open.length, href: "/opportunities" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={greeting(owner.name)} subtitle={showDateTime(new Date().toISOString())} />

      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <MorganAvatar className="h-12 w-12" />
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="font-display text-xl">Morgan</h2>
            {review ? (
              <>
                <div className="mt-1">
                  <Words text={review.summary_markdown.split("\n")[0]} />
                </div>
                <p className="mt-1 text-sm text-muted">
                  {[showDateTime(review.created_at), waiting > 0 && `${plural(waiting, "suggestion")} waiting for you`, todo > 0 && `${plural(todo, "job")} on your list`].filter(Boolean).join(" · ")}
                </p>
              </>
            ) : (
              <p className="mt-1 text-muted">Your AI head of marketing. Morgan hasn&apos;t done a review yet.</p>
            )}
          </div>
          <Link href="/morgan" className="btn btn-primary">
            Open Morgan
          </Link>
        </div>
      </Card>

      <Card title="How we're doing" subtitle="From your main Avorria admin" action={<PeriodLinks path="/admin" current={period} />}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure label="Bookings" now={performance.now.bookings} before={performance.before.bookings} />
          <Figure label="Enquiries" now={performance.now.enquiries} before={performance.before.enquiries} />
          <Figure label="Waiting list" now={performance.now.waitingList} before={performance.before.waitingList} />
          <Figure label="Finished visits" now={performance.now.visitValuePence} before={performance.before.visitValuePence} show={gbp} />
        </div>
        <Link href={`/analytics?range=${period}`} className="mt-4 inline-block text-sm underline">
          See where they came from
        </Link>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7" title="Needs your attention">
          {attention.length === 0 ? (
            <p className="well p-4 text-sm text-muted">Nothing right now.</p>
          ) : (
            <ul className="grid gap-3">
              {attention.map((a) => (
                <li key={a.text} className="well flex items-center justify-between gap-3 p-4 text-sm">
                  <span className="min-w-0 break-words">{a.text}</span>
                  <Link href={a.href} className="btn btn-outline shrink-0 !min-h-10 !px-4 !text-sm">
                    {a.action}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-5" title="Next events" action={<Link href="/industry#events" className="text-sm underline">All events</Link>}>
          {upcoming.length === 0 ? (
            <p className="well p-4 text-sm text-muted">None added yet.</p>
          ) : (
            <ul className="grid gap-2">
              {upcoming.slice(0, 4).map((e) => (
                <li key={e.id} className="well flex justify-between gap-3 p-3 text-sm">
                  <span className="min-w-0 break-words">{String(e.name)}</span>
                  <span className="shrink-0 text-muted">{showDate(String(e.start_date))}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="What you're tracking">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {watching.map((w) => (
            <Link key={w.label} href={w.href} className="well p-4 transition-colors hover:bg-panel/70">
              <p className="text-sm text-muted">{w.label}</p>
              <p className="font-display mt-1 text-2xl">{w.value}</p>
            </Link>
          ))}
        </div>
      </Card>

      <Card title="Latest updates" action={<Link href="/intelligence" className="text-sm underline">All updates</Link>}>
        {timeline.length === 0 ? (
          <p className="well p-4 text-sm text-muted">
            Nothing yet. Add <Link href="/competitors" className="underline">competitor pages</Link> or{" "}
            <Link href="/industry" className="underline">news feeds</Link>, then switch on their automations in{" "}
            <Link href="/settings" className="underline">Settings</Link>.
          </p>
        ) : (
          <Timeline entries={timeline} />
        )}
      </Card>
    </div>
  );
}
