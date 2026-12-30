import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function IntelligencePage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Intelligence & Alerts"
      subtitle="Central notification engine, brand & reputation monitoring, and AI search visibility tracking."
      phase="Phase 2 & 6 Target"
      capabilities={[
        "Custom alert rules with immediate, daily digest, and weekly summary modes",
        "Avorria & competitor brand mention tracking with confidence indicators",
        "AI search visibility library across buyer-intent cycling queries",
        "Read, snooze, and archive controls with full alert history",
      ]}
    />
  );
}
