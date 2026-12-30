import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function AskMorganPage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Ask Morgan"
      subtitle="Avorria's marketing strategist, competitive intelligence analyst, and industry researcher powered by the OpenAI Responses API."
      phase="Phase 5 Target"
      capabilities={[
        "Web search & multi-source cycling industry research",
        "10 structured research workflows (competitors, SEO, events, manufacturers, partners)",
        "Evidence-tiered outputs: Verified Facts, Third-Party Estimates, AI Interpretation, Recommendations",
        "Persistent conversation history, citations & saved strategy reports",
      ]}
    />
  );
}
