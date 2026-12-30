import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function SocialPage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Social Intelligence"
      subtitle="Monitored competitor accounts, public engagement tracking, Avorria authenticated analytics, and draft-only content calendar."
      phase="Phase 4 Target"
      capabilities={[
        "Instagram, Facebook, TikTok, YouTube, LinkedIn, X, and authorised Reddit monitoring",
        "Strict separation of public competitor data vs Avorria private analytics",
        "Theme, hashtag, and publishing frequency analysis",
        "Avorria social content calendar (drafts require owner approval)",
      ]}
    />
  );
}
