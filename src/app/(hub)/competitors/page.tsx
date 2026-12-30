import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function CompetitorsPage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Competitor Intelligence"
      subtitle="Competitor profiles, normalised SHA-256 page change detection, and 30/90/180/365-day historical comparisons."
      phase="Phase 2 Target"
      capabilities={[
        "9 configurable cycling competitor categories",
        "Full competitor & monitored domain CRUD",
        "Normalised page snapshots with SHA-256 hash deduplication",
        "Multi-competitor comparison matrix without fabricated metrics",
      ]}
    />
  );
}
