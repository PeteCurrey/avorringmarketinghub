import type { Metadata } from "next";
import { runAutomationAction, savePeriodAction, switchAutomationAction } from "@/app/(hub)/actions";
import { ActionButton } from "@/components/hub/ActionButton";
import { LinkedAccounts } from "@/components/hub/LinkedAccounts";
import { MorganSettings } from "@/components/hub/MorganSettings";
import { Card, PageHeader, StatusPill } from "@/components/ui/DeskPrimitives";
import { getAiConnection, getAiSettings, getSpend, MODELS } from "@/lib/ai/openai";
import { requireOwner } from "@/lib/auth/owner";
import { describeSchedule } from "@/lib/automations/schedule";
import { TASKS } from "@/lib/automations/tasks";
import { showDateTime } from "@/lib/dates";
import { gbp } from "@/lib/gbp";
import { getGoogle } from "@/lib/google/connection";
import { getHubState, listAutomations } from "@/lib/marketing/data";
import { PERIODS, type Period } from "@/lib/marketing/performance";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  await requireOwner();
  const db = createSupabaseAdminClient();
  const [{ google: googleResult }, { period }, saved, google, openAi, ai, spend] = await Promise.all([
    searchParams,
    getHubState(),
    listAutomations(),
    getGoogle(db),
    getAiConnection(db),
    getAiSettings(db),
    getSpend(db),
  ]);
  // Before the key has been checked, every model is offered.
  const models = MODELS.filter((m) => m.id === ai.model || openAi.models.length === 0 || openAi.models.includes(m.id));
  const automations = Object.entries(TASKS).flatMap(([slug, task]) => {
    const row = saved.find((a) => a.slug === slug);
    return row ? [{ task, row }] : [];
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" />

      <div id="accounts" className="scroll-mt-32">
        <LinkedAccounts google={google} openAi={openAi} result={googleResult} />
      </div>

      <Card title="Morgan" subtitle={`About ${gbp(spend.month)} spent this month, and ${gbp(spend.today)} today.`}>
        <MorganSettings
          key={`${ai.model}-${ai.dailyCapPence}-${ai.monthlyCapPence}`}
          instructions={ai.instructions}
          model={ai.model}
          models={models.map((m) => ({ id: m.id, label: `${m.name} (${m.about.toLowerCase()})` }))}
          daily={(ai.dailyCapPence / 100).toFixed(2)}
          monthly={(ai.monthlyCapPence / 100).toFixed(2)}
        />
      </Card>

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
                <ActionButton action={runAutomationAction.bind(null, row.slug)} label="Run now" busyLabel="Running…" refreshAfter ariaLabel={`Run now: ${task.name}`} />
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

    </div>
  );
}
