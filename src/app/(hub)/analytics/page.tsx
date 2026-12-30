import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function AnalyticsPage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Avorria Performance Analytics"
      subtitle="Marketing-to-revenue measurement connecting GA4 and Search Console with first-party Avorria bookings and ledger records."
      phase="Phase 6 Target"
      capabilities={[
        "First-party Avorria bookings, enquiries, and revenue as source of truth",
        "Direct, assisted, and unattributed revenue separation",
        "UTM campaign attribution without duplicating customer or booking records",
        "Landing page conversion and repeat customer analysis",
      ]}
    />
  );
}
