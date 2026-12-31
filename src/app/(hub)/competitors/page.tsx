import type { Metadata } from "next";
import { RecordList } from "@/components/hub/RecordList";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { showDateTime } from "@/lib/dates";
import { listRecords, listWatchedPages } from "@/lib/marketing/data";
import { baseItem, facts } from "@/lib/marketing/items";

export const metadata: Metadata = { title: "Competitors" };

export default async function CompetitorsPage() {
  await requireOwner();
  const [competitors, pages] = await Promise.all([listRecords("competitors"), listWatchedPages()]);

  return (
    <div className="space-y-6">
      <PageHeader title="Competitors" subtitle="Keep notes on each one, and get told when the words on their pages change." />
      <Card>
        <RecordList
          kind="competitors"
          addLabel="Add a competitor"
          empty="No competitors yet. Add one with its prices page to start watching it."
          removeWarning="We'll stop watching their pages. Past changes stay in Updates."
          items={competitors.map((c) => {
            const mine = pages.filter((p) => p.competitor_id === c.id);
            const checked = mine.map((p) => p.last_checked_at).filter((d) => d !== null).sort().at(-1);
            const broken = mine.filter((p) => p.last_error);
            return {
              ...baseItem("competitors", { ...c, pages: mine.map((p) => p.url) }, String(c.name)),
              badge: mine.length === 0 ? undefined : c.monitoring_active ? { text: "Watching", tone: "good" } : { text: "Not watching", tone: "neutral" },
              facts: facts(
                c.location,
                mine.length > 0 && `${mine.length} ${mine.length === 1 ? "page" : "pages"}`,
                mine.length > 0 && (checked ? `checked ${showDateTime(checked)}` : "not checked yet")
              ),
              warning: broken.map((p) => `${p.url}: ${p.last_error}`).join(" ") || undefined,
              link: (c.website as string | null) ?? undefined,
            };
          })}
        />
      </Card>
    </div>
  );
}
