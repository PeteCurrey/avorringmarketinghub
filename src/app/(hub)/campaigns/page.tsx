import type { Metadata } from "next";
import { RecordList } from "@/components/hub/RecordList";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { showDate } from "@/lib/dates";
import { gbp } from "@/lib/gbp";
import { listRecords } from "@/lib/marketing/data";
import { baseItem, facts } from "@/lib/marketing/items";
import { campaignLink, CAMPAIGN_STATUS, LINK_PLACES } from "@/lib/marketing/records";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  await requireOwner();
  const campaigns = (await listRecords("campaigns")).reverse();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaigns"
        subtitle="Plan each one, then use its links. Google Analytics shows which link visitors followed, if they accept cookies."
      />
      <Card>
        <RecordList
          kind="campaigns"
          addLabel="Add a campaign"
          empty="No campaigns yet."
          removeWarning="Links you've already shared will keep working."
          items={campaigns.map((c) => ({
            ...baseItem("campaigns", c, String(c.name)),
            badge: { text: CAMPAIGN_STATUS[String(c.status)] ?? String(c.status), tone: c.status === "active" ? "good" : "neutral" },
            facts: facts(
              c.target_audience,
              c.start_date && `from ${showDate(String(c.start_date))}`,
              c.end_date && `to ${showDate(String(c.end_date))}`,
              c.budget_pence !== null && `budget ${gbp(Number(c.budget_pence))}`
            ),
            copyLinks: c.utm_campaign ? LINK_PLACES.map((p) => ({ label: p.label, url: campaignLink(String(c.utm_campaign), p) })) : undefined,
          }))}
        />
      </Card>
    </div>
  );
}
