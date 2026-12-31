import type { Metadata } from "next";
import Link from "next/link";
import { markReadAction } from "@/app/(hub)/actions";
import { ActionButton } from "@/components/hub/ActionButton";
import { Timeline } from "@/components/hub/Timeline";
import { Card, PageHeader } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { showDateTime } from "@/lib/dates";
import { listUnreadAlerts } from "@/lib/marketing/data";
import { getTimeline } from "@/lib/marketing/timeline";

export const metadata: Metadata = { title: "Updates" };

export default async function UpdatesPage() {
  await requireOwner();
  const [alerts, timeline] = await Promise.all([listUnreadAlerts(50), getTimeline(100)]);
  return (
    <div className="space-y-6">
      <PageHeader title="Updates" subtitle="What your automations have found: competitor changes, industry news and weekly reports." />
      <Card
        title="Unread alerts"
        action={
          alerts.length > 1 ? <ActionButton action={markReadAction.bind(null, null)} label="Mark all read" busyLabel="Saving…" /> : undefined
        }
      >
        {alerts.length === 0 ? (
          <p className="well p-4 text-sm text-muted">You&apos;re up to date.</p>
        ) : (
          <ul className="grid gap-3">
            {alerts.map((a) => (
              <li key={a.id} className="well flex flex-wrap items-start justify-between gap-3 p-4 text-sm">
                <div className="min-w-0 flex-1 basis-60">
                  <h3 className="break-words text-base">{a.title}</h3>
                  <p className="whitespace-pre-line break-words text-muted">{a.body}</p>
                  <p className="mt-1 text-xs text-muted">{showDateTime(a.created_at)}</p>
                </div>
                <ActionButton action={markReadAction.bind(null, a.id)} label="Mark read" busyLabel="Saving…" ariaLabel={`Mark read: ${a.title}`} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Everything so far">
        {timeline.length === 0 ? (
          <p className="well p-4 text-sm text-muted">
            Nothing yet. Automations are switched on in <Link href="/settings" className="underline">Settings</Link>.
          </p>
        ) : (
          <Timeline entries={timeline} full />
        )}
      </Card>
    </div>
  );
}
