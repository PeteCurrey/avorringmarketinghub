import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function OpportunitiesPage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Business Opportunities"
      subtitle="Commercial development pipeline for fleets, bike parks, trail centres, employers, Cycle to Work providers, and insurers."
      phase="Phase 6 Target"
      capabilities={[
        "Structured prospect records with discovery source and supporting evidence",
        "Opportunity scoring (0–100) and defensible value estimates",
        "Manual qualification and owner approval workflow",
        "No automated outreach or unverified personal contact scraping",
      ]}
    />
  );
}
