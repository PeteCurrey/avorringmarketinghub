import { redirect } from "next/navigation";
import { signOutOwnerAction } from "@/app/login/actions";
import { HubShell } from "@/components/hub/HubShell";
import { Card } from "@/components/ui/DeskPrimitives";
import { currentOwner } from "@/lib/auth/owner";
import { getHubState } from "@/lib/marketing/data";

export const dynamic = "force-dynamic";

export default async function HubLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const owner = await currentOwner();
  if (!owner) redirect("/login");
  const { ready, unreadAlerts } = await getHubState();

  return (
    <HubShell ownerName={owner.name} unreadAlerts={unreadAlerts} signOutAction={signOutOwnerAction}>
      {ready ? (
        children
      ) : (
        <Card title="The marketing records can't be opened">
          <p className="text-sm text-muted">
            The database didn&apos;t answer, or its marketing tables haven&apos;t been added yet. Refresh the page in a minute. If it stays like
            this, check that <code>202612300001_marketing_intelligence_foundation.sql</code> has been run in Supabase.
          </p>
        </Card>
      )}
    </HubShell>
  );
}
