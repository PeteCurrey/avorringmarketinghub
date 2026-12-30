import { redirect } from "next/navigation";
import { signOutOwnerAction } from "@/app/login/actions";
import { HubShell } from "@/components/hub/HubShell";
import { currentOwner } from "@/lib/auth/owner";
import { getCommandCentreSnapshot } from "@/lib/marketing/data";

export const dynamic = "force-dynamic";

export default async function HubLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const owner = await currentOwner();
  if (!owner) redirect("/login");

  const snapshot = await getCommandCentreSnapshot();
  const connectedCount = snapshot.integrations.filter((i) => i.status === "connected").length;

  return (
    <HubShell
      ownerName={owner.name}
      unreadAlerts={snapshot.kpis.unreadAlerts}
      connectedCount={connectedCount}
      totalIntegrations={snapshot.integrations.length}
      monthlyAiSpendPence={snapshot.monthlyAiSpendPence}
      monthlyAiCapPence={snapshot.monthlyAiCapPence}
      signOutAction={signOutOwnerAction}
    >
      {children}
    </HubShell>
  );
}
