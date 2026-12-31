import type { Metadata } from "next";
import Link from "next/link";
import { MorganAvatar } from "@/components/hub/MorganAvatar";
import { MorganChat } from "@/components/hub/MorganChat";
import { ReviewButton } from "@/components/hub/ReviewButton";
import { SuggestionCard } from "@/components/hub/Suggestions";
import { Words } from "@/components/hub/Words";
import { Card } from "@/components/ui/DeskPrimitives";
import { isOpenAiConfigured } from "@/lib/ai/openai";
import { requireOwner } from "@/lib/auth/owner";
import { MORGAN_DAILY } from "@/lib/automations/tasks";
import { showDate, showDateTime } from "@/lib/dates";
import { listAutomations, listReportsOf } from "@/lib/marketing/data";
import { WORKFLOWS } from "@/lib/morgan/brief";
import { getChat } from "@/lib/morgan/chat";
import { REJECT_REASONS, type RejectReason } from "@/lib/morgan/labels";
import { MORGAN_REPORTS } from "@/lib/morgan/review";
import { describeDetails, listSuggestions } from "@/lib/morgan/suggestions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Morgan" };

export default async function MorganPage() {
  await requireOwner();
  const db = createSupabaseAdminClient();
  const [reports, suggestions, chat, automations] = await Promise.all([listReportsOf(MORGAN_REPORTS, 5), listSuggestions(db), getChat(db), listAutomations()]);
  const ready = isOpenAiConfigured();
  const daily = automations.find((a) => a.slug === MORGAN_DAILY);
  const waiting = suggestions.filter((s) => s.decision === "pending").sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const todo = suggestions.filter((s) => s.decision === "approved" && !s.done);
  const past = suggestions.filter((s) => s.decision === "rejected" || s.done).slice(0, 20);
  const [latest, ...earlier] = reports;

  return (
    <div className="space-y-6">
      <div className="mb-8 flex flex-wrap items-center gap-4">
        <MorganAvatar className="h-16 w-16" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="font-display text-3xl sm:text-4xl">Morgan</h1>
          <p className="text-muted">Your AI head of marketing. Nothing is published, sent or spent without you.</p>
        </div>
      </div>

      {!ready && (
        <Card title="Morgan needs your OpenAI key">
          <p className="text-sm text-muted">
            This app can&apos;t see one yet. <Link href="/settings#accounts" className="underline">Linked accounts in Settings</Link> shows where it goes.
          </p>
        </Card>
      )}

      <Card
        title={latest ? latest.title : "Morning review"}
        subtitle={latest ? showDateTime(latest.created_at) : undefined}
      >
        {latest ? (
          <Words text={latest.summary_markdown} />
        ) : (
          <p className="text-muted">
            Each morning Morgan checks your bookings, Google figures, competitors, news and events, then tells you what matters. It also looks for searches to win, events and new business.
          </p>
        )}
        {ready && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <ReviewButton on={Boolean(daily?.enabled)} />
          </div>
        )}
        {earlier.length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="min-h-9 cursor-pointer py-1.5">Earlier reviews</summary>
            <ul className="mt-2 grid gap-3">
              {earlier.map((r) => (
                <li key={r.id} className="well p-4">
                  <h3 className="mb-1 text-base">{r.title}</h3>
                  <Words text={r.summary_markdown} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card title="Waiting for your say" subtitle={waiting.length > 0 ? "Say yes or no to each. Morgan learns from both." : undefined}>
        {waiting.length === 0 ? (
          <p className="well p-4 text-sm text-muted">Nothing waiting.</p>
        ) : (
          <ul className="grid gap-3">
            {waiting.map((s) => (
              <SuggestionCard key={s.id} s={s} details={describeDetails(s)} />
            ))}
          </ul>
        )}
      </Card>

      {todo.length > 0 && (
        <Card title="Your to-do list" subtitle="What you've said yes to">
          <ul className="grid gap-3">
            {todo.map((s) => (
              <SuggestionCard key={s.id} s={s} details={[]} />
            ))}
          </ul>
        </Card>
      )}

      <Card title="Ask Morgan">
        <div id="chat" className="scroll-mt-32">
          <MorganChat saved={chat} starters={WORKFLOWS} />
        </div>
      </Card>

      {past.length > 0 && (
        <Card title="Past suggestions">
          <ul className="grid gap-2">
            {past.map((s) => (
              <li key={s.id} className="well flex flex-wrap justify-between gap-x-4 p-3 text-sm">
                <span className="min-w-0 break-words">{s.title}</span>
                <span className="text-muted">
                  {[s.done ? "Done" : (REJECT_REASONS[s.feedback as RejectReason] ?? "Turned down"), s.note, showDate(s.createdAt.slice(0, 10))].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
