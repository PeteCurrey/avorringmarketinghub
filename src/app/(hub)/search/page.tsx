import type { Metadata } from "next";
import { SearchTable } from "@/components/hub/GoogleFigures";
import { RecordList } from "@/components/hub/RecordList";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { showDate } from "@/lib/dates";
import { getGoogle } from "@/lib/google/connection";
import { listRecords } from "@/lib/marketing/data";
import { baseItem, facts } from "@/lib/marketing/items";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Keywords" };

function movement(now: number | null, before: number | null): string | false {
  if (now === null || before === null || now === before) return false;
  return now < before ? `up ${before - now}` : `down ${now - before}`;
}

export default async function KeywordsPage() {
  await requireOwner();
  const [keywords, google] = await Promise.all([listRecords("keywords"), getGoogle(createSupabaseAdminClient())]);
  const searches = google.search.figures?.searches ?? [];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Keywords"
        subtitle={
          google.connected && google.search.allowed
            ? "The searches you want to be found for. Google fills in the position when you've been shown for one."
            : "The searches you want to be found for. Connect Google in Settings to have positions filled in for you."
        }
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
      {searches.length > 0 && (
        <Card title="What people really searched" subtitle="From Google, over 28 days">
          <SearchTable heading="Search" rows={searches} />
        </Card>
      )}
    </div>
  );
}
