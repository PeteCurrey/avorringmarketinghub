import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function IndustryPage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Cycling Industry Radar"
      subtitle="Configurable cycling news sources, deduplicated intelligence feed, and integrated Cycling Events Calendar."
      phase="Phase 2 Target"
      capabilities={[
        "Unlimited RSS, website, API, and newsletter sources (BikeBiz, Pinkbike, BikeRadar, British Cycling, etc.)",
        "Canonical URL + content fingerprint deduplication",
        "Cycling Events Calendar (COREbike, iceBike, Eurobike, MTB racing, bike parks, demo days)",
        "List, calendar, and map views with advance opportunity alerts",
      ]}
    />
  );
}
