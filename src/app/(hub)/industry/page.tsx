import type { Metadata } from "next";
import Link from "next/link";
import { RecordList, type RecordItem } from "@/components/hub/RecordList";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { showDate, showDateTime, ukDate } from "@/lib/dates";
import { listArticles, listRecords, type Row } from "@/lib/marketing/data";
import { baseItem, facts } from "@/lib/marketing/items";
import { EVENT_STATUS } from "@/lib/marketing/records";

export const metadata: Metadata = { title: "Industry" };

const eventItem = (e: Row): RecordItem => ({
  ...baseItem("events", e, String(e.name)),
  badge: { text: EVENT_STATUS[String(e.status)] ?? String(e.status), tone: e.status === "confirmed" ? "good" : e.status === "cancelled" ? "bad" : "warn" },
  facts: facts(
    e.end_date && e.end_date !== e.start_date ? `${showDate(String(e.start_date))} to ${showDate(String(e.end_date))}` : showDate(String(e.start_date)),
    e.location,
    e.event_category
  ),
  link: (e.official_url as string | null) ?? undefined,
});

export default async function IndustryPage() {
  await requireOwner();
  const [events, sources, articles] = await Promise.all([listRecords("events"), listRecords("sources"), listArticles(30)]);
  const today = ukDate();
  const isPast = (e: Row) => String(e.end_date ?? e.start_date) < today;
  const ordered = [...events.filter((e) => !isPast(e)), ...events.filter(isPast).reverse()];

  return (
    <div className="space-y-6">
      <PageHeader title="Industry" subtitle="Bike trade news and the events worth being at." />

      <Card title="News">
        {articles.length === 0 ? (
          <p className="well p-4 text-sm text-muted">
            No articles yet. Add a feed below, then run &ldquo;Collect industry news&rdquo; in <Link href="/settings" className="underline">Settings</Link>.
          </p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {articles.map((a) => (
              <li key={a.id} className="well p-4">
                <p className="text-xs text-muted">
                  {a.category} · {showDate(a.published_at ?? a.discovered_at)}
                </p>
                <h3 className="mt-1 break-words text-base">
                  <a href={a.canonical_url} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4 hover:decoration-ink">
                    {a.headline}
                  </a>
                </h3>
                {a.extracted_summary && <p className="mt-1 line-clamp-2 break-words text-sm text-muted">{a.extracted_summary}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div id="events" className="scroll-mt-28">
        <Card title="Events">
          <RecordList
            kind="events"
            addLabel="Add an event"
            empty="No events yet."
            removeWarning="It will come off your calendar."
            items={ordered.map((e) => (isPast(e) ? { ...eventItem(e), badge: { text: "Past", tone: "neutral" } } : eventItem(e)))}
          />
        </Card>
      </div>

      <Card title="News feeds" subtitle="Where the news above comes from">
        <RecordList
          kind="sources"
          addLabel="Add a news feed"
          empty="No feeds yet."
          removeWarning="Articles already collected will stay."
          items={sources.map((s) => ({
            ...baseItem("sources", s, String(s.name)),
            badge: s.enabled ? { text: "On", tone: "good" } : { text: "Off", tone: "neutral" },
            facts: facts(s.monitoring_category, s.last_success_at ? `last read ${showDateTime(String(s.last_success_at))}` : "not read yet"),
            warning: (s.last_error as string | null) ?? undefined,
          }))}
        />
      </Card>
    </div>
  );
}
