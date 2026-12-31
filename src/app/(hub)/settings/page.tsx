import type { Metadata } from "next";
import { runAutomationAction, savePeriodAction, switchAutomationAction } from "@/app/(hub)/actions";
import { ActionButton } from "@/components/hub/ActionButton";
import { Card, PageHeader, StatusPill } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { describeSchedule } from "@/lib/automations/schedule";
import { TASKS } from "@/lib/automations/tasks";
import { showDateTime } from "@/lib/dates";
import { getHubState, listAutomations } from "@/lib/marketing/data";
import { PERIODS, type Period } from "@/lib/marketing/performance";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireOwner();
  const [{ period }, saved] = await Promise.all([getHubState(), listAutomations()]);
  const automations = Object.entries(TASKS).flatMap(([slug, task]) => {
    const row = saved.find((a) => a.slug === slug);
    return row ? [{ task, row }] : [];
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" />

      <Card title="Automations" subtitle="Switch these on to have them run by themselves, or run one now.">
        <ul className="grid gap-3">
          {automations.map(({ task, row }) => (
            <li key={row.slug} className="well p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base">{task.name}</h3>
                <StatusPill tone={row.enabled ? "good" : "neutral"}>{row.enabled ? "On" : "Off"}</StatusPill>
              </div>
              <p className="mt-0.5 text-sm text-muted">{task.about}</p>
              <p className="mt-1 text-sm text-muted">
                {[
                  describeSchedule(row.cron_expression ?? "0 6 * * *"),
                  row.last_run_at ? `last run ${showDateTime(row.last_run_at)}` : "never run",
                  row.enabled && row.next_run_at && `next ${showDateTime(row.next_run_at)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {row.last_error && (
                <p className="mt-1 break-words text-sm text-[#5b1d0e]">
                  {row.last_status === "failed" ? "Last run didn't work" : "Problems last time"}: {row.last_error}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <ActionButton
                  action={switchAutomationAction.bind(null, row.slug, !row.enabled)}
                  label={row.enabled ? "Switch off" : "Switch on"}
                  busyLabel="Saving…"
                  ariaLabel={`${row.enabled ? "Switch off" : "Switch on"}: ${task.name}`}
                />
                <ActionButton action={runAutomationAction.bind(null, row.slug)} label="Run now" busyLabel="Running…" ariaLabel={`Run now: ${task.name}`} />
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Usual period" subtitle="What Today and Analytics show first">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(PERIODS) as Period[]).map((p) =>
            p === period ? (
              <span key={p} className="btn btn-primary !min-h-10 !px-4 !text-sm">
                {PERIODS[p]} days
              </span>
            ) : (
              <ActionButton key={p} action={savePeriodAction.bind(null, p)} label={`${PERIODS[p]} days`} busyLabel="Saving…" />
            )
          )}
        </div>
      </Card>

      <Card title="Outside accounts">
        <p className="text-sm text-muted">
          None are connected. Google Analytics, Search Console, social media and AI each need their own account access and some building before they can
          show anything here, so their sections have been left out until then. Morgan is in your main Avorria admin.
        </p>
      </Card>
    </div>
  );
}
