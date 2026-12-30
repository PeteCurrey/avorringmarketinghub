import { ModuleFoundationView } from "@/components/hub/ModuleFoundationView";
import { requireOwner } from "@/lib/auth/owner";

export default async function SearchSeoPage() {
  await requireOwner();
  return (
    <ModuleFoundationView
      title="Search & SEO Intelligence"
      subtitle="Keyword database, historical ranking tracker, Search Console / GA4 / Semrush / Ahrefs adapters, and content opportunities."
      phase="Phase 3 Target"
      capabilities={[
        "14 seeded cycling keyword groups with CSV import/export",
        "UK-wide, regional, and local desktop/mobile ranking snapshots",
        "Optional GSC, GA4, GBP, Semrush, and Ahrefs provider adapters",
        "Content opportunity engine (gaps, cannibalisation, decay, briefs)",
      ]}
    />
  );
}
