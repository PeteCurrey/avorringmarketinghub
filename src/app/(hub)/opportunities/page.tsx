import type { Metadata } from "next";
import { RecordList } from "@/components/hub/RecordList";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { showDate, ukDate } from "@/lib/dates";
import { gbp } from "@/lib/gbp";
import { listRecords, type Row } from "@/lib/marketing/data";
import { baseItem, facts } from "@/lib/marketing/items";
import { OPEN_OPPORTUNITY, OPPORTUNITY_STATUS } from "@/lib/marketing/records";

export const metadata: Metadata = { title: "Opportunities" };

const isOpen = (o: Row) => OPEN_OPPORTUNITY.includes(String(o.status));
/** Open ones first, soonest next step at the top. */
const byNextStep = (a: Row, b: Row) =>
  Number(isOpen(b)) - Number(isOpen(a)) || String(a.next_follow_up_date ?? "9999").localeCompare(String(b.next_follow_up_date ?? "9999"));

export default async function OpportunitiesPage() {
  await requireOwner();
  const opportunities = (await listRecords("opportunities")).sort(byNextStep);
  const today = ukDate();
  const open = opportunities.filter(isOpen);
  const value = open.reduce((sum, o) => sum + Number(o.estimated_value_pence ?? 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Opportunities"
        subtitle={open.length > 0 ? `${open.length} open, worth roughly ${gbp(value)} a year if you won them all.` : "Fleets, bike parks, employers and partners worth talking to."}
      />
      <Card>
        <RecordList
          kind="opportunities"
          addLabel="Add an opportunity"
          empty="No opportunities yet."
          removeWarning="It will come off your list."
          items={opportunities.map((o) => {
            const due = o.next_follow_up_date as string | null;
            const late = isOpen(o) && due !== null && due < today;
            const step = facts(o.recommended_next_action, due && showDate(due)).join(", ");
            return {
              ...baseItem("opportunities", o, String(o.organisation)),
              badge: {
                text: OPPORTUNITY_STATUS[String(o.status)] ?? String(o.status),
                tone: o.status === "won" ? "good" : o.status === "lost" ? "bad" : "neutral",
              },
              facts: facts(
                o.opportunity_category,
                o.location,
                o.estimated_value_pence !== null && `about ${gbp(Number(o.estimated_value_pence))} a year`,
                step && !late && `next: ${step}`
              ),
              warning: late ? `Overdue: ${step}` : undefined,
              link: (o.website as string | null) ?? undefined,
            };
          })}
        />
      </Card>
    </div>
  );
}
