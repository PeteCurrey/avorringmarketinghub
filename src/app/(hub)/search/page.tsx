import type { Metadata } from "next";
import { RecordList } from "@/components/hub/RecordList";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { showDate } from "@/lib/dates";
import { listRecords } from "@/lib/marketing/data";
import { baseItem, facts } from "@/lib/marketing/items";

export const metadata: Metadata = { title: "Keywords" };

function movement(now: number | null, before: number | null): string | false {
  if (now === null || before === null || now === before) return false;
  return now < before ? `up ${before - now}` : `down ${now - before}`;
}

export default async function KeywordsPage() {
  await requireOwner();
  const keywords = await listRecords("keywords");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Keywords"
        subtitle="The searches you want to be found for. Positions are typed in by you, because Google isn't connected."
      />
      <Card>
        <RecordList
          kind="keywords"
          addLabel="Add a keyword"
          empty="No keywords yet."
          removeWarning="Its positions will be deleted too."
          items={keywords.map((k) => {
            const now = k.current_ranking as number | null;
            return {
              ...baseItem("keywords", k, String(k.keyword)),
              badge: now === null ? { text: "Not ranked", tone: "neutral" } : { text: `Position ${now}`, tone: now <= 10 ? "good" : "warn" },
              facts: facts(
                k.geographic_target,
                movement(now, k.previous_ranking as number | null),
                k.last_checked_at && `updated ${showDate(String(k.last_checked_at))}`
              ),
              link: (k.target_url as string | null) ?? undefined,
            };
          })}
        />
      </Card>
    </div>
  );
}
