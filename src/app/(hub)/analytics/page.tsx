import type { Metadata } from "next";
import { Bars, Figure } from "@/components/hub/Figures";
import { SearchCard, VisitsCard } from "@/components/hub/GoogleFigures";
import { PeriodLinks } from "@/components/hub/PeriodLinks";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { gbp } from "@/lib/gbp";
import { getGoogle } from "@/lib/google/connection";
import { getHubState } from "@/lib/marketing/data";
import { getPerformance, isPeriod, PERIODS } from "@/lib/marketing/performance";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireOwner();
  const [{ range }, hub] = await Promise.all([searchParams, getHubState()]);
  const period = isPeriod(range) ? range : hub.period;
  const { now, before, heardFrom, bookedVia, waitingListFrom } = await getPerformance(PERIODS[period]);
  const google = await getGoogle(createSupabaseAdminClient());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        subtitle="Bookings and enquiries come from your main Avorria admin."
        action={<PeriodLinks path="/analytics" current={period} />}
      />
      <Card title={`Last ${PERIODS[period]} days`}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure label="Bookings made" now={now.bookings} before={before.bookings} />
          <Figure label="Cancelled" now={now.cancelled} before={before.cancelled} />
          <Figure label="Enquiries" now={now.enquiries} before={before.enquiries} />
          <Figure label="New customer accounts" now={now.newClients} before={before.newClients} />
          <Figure label="Waiting list" now={now.waitingList} before={before.waitingList} />
          <Figure label="Asked about Care" now={now.careInterest} before={before.careInterest} />
          <Figure label="Visits finished" now={now.visitsDone} before={before.visitsDone} />
          <Figure label="Value of those visits" now={now.visitValuePence} before={before.visitValuePence} show={gbp} />
        </div>
      </Card>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Card title="How they heard of us" subtitle="Asked when they book">
          <Bars rows={heardFrom} empty="No bookings in this period." />
        </Card>
        <Card title="How they booked">
          <Bars rows={bookedVia} empty="No bookings in this period." />
        </Card>
        <Card title="Where the waiting list came from" subtitle="From the link they followed">
          <Bars rows={waitingListFrom} empty="Nobody joined in this period." />
        </Card>
      </div>
      <SearchCard google={google} />
      <VisitsCard google={google} />
    </div>
  );
}
