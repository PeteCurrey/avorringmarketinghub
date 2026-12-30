import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function CampaignsPage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Campaigns & Content Studio"
      subtitle="Campaign management, UTM tracking, and Morgan-assisted content drafts gated by owner approval."
      phase="Phase 6 Target"
      capabilities={[
        "Campaign CRUD with budgets, channels, UTM tags, and linked keywords",
        "Morgan Content Studio for articles, landing page briefs, emails, and announcements",
        "Strict draft-until-approved workflow",
        "Grounded in Avorria's real services and pricing",
      ]}
    />
  );
}
