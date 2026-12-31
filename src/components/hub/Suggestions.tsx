"use client";

import { useState, useTransition } from "react";
import { approveSuggestionAction, finishSuggestionAction, rejectSuggestionAction, type ActionResult } from "@/app/(hub)/actions";
import { CopyButton } from "@/components/hub/CopyButton";
import { Words } from "@/components/hub/Words";
import { StatusPill } from "@/components/ui/DeskPrimitives";
import { APPROVE_LABEL, REJECT_REASONS, type RejectReason, type Suggestion } from "@/lib/morgan/labels";

const importance = (score: number) => (score >= 85 ? "Do this first" : score >= 70 ? "Worth doing soon" : score >= 45 ? "Worth doing" : "Small");

/** One suggestion: waiting for an answer, or approved and still to do. */
export function SuggestionCard({ s, details }: { s: Suggestion; details: Array<{ label: string; text: string }> }) {
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const waiting = s.decision === "pending";

  const act = (run: () => Promise<ActionResult>) =>
    start(async () => {
      setError("");
      try {
        setError((await run()).error ?? "");
      } catch {
        setError("That wasn't saved. Check your connection and try again.");
      }
    });

  return (
    <li className="well p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="break-words text-lg">{s.title}</h3>
        {waiting && s.score !== null && <StatusPill tone={s.score >= 70 ? "good" : "neutral"}>{importance(s.score)}</StatusPill>}
      </div>
      <div className="mt-2 text-sm">
        <Words text={s.action} />
      </div>

      {s.draft && (
        <details className="mt-3 text-sm" open={!waiting}>
          <summary className="min-h-9 cursor-pointer py-1.5">Read the words Morgan wrote</summary>
          <p className="mt-1 whitespace-pre-line rounded-xl bg-raised p-4 [overflow-wrap:anywhere]">{s.draft}</p>
          <div className="mt-2">
            <CopyButton label="Copy the words" text={s.draft} />
          </div>
        </details>
      )}
      <details className="mt-1 text-sm">
        <summary className="min-h-9 cursor-pointer py-1.5">Why Morgan suggests it</summary>
        <div className="mt-1 grid gap-3">
          <div>
            <p className="text-xs text-muted">Facts Morgan looked up</p>
            <ul className="list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">
              {s.facts.map((f, i) => (
                <li key={i}>
                  {f.text}
                  {f.url && (
                    <>
                      {" "}
                      <a href={f.url} target="_blank" rel="noreferrer" className="underline">
                        {new URL(f.url).hostname.replace(/^www\./, "")}
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {s.estimates.length > 0 && (
            <div>
              <p className="text-xs text-muted">Estimates, not checked</p>
              <ul className="list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">
                {s.estimates.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <p className="text-xs text-muted">Morgan&apos;s view</p>
            <Words text={s.view} />
          </div>
        </div>
      </details>
      {waiting && details.length > 0 && (
        <details className="mt-1 text-sm">
          <summary className="min-h-9 cursor-pointer py-1.5">What gets added</summary>
          <dl className="mt-1 grid gap-3 sm:grid-cols-2">
            {details.map((d) => (
              <div key={d.label}>
                <dt className="text-xs text-muted">{d.label}</dt>
                <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{d.text}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {refusing ? (
        <div className="mt-3 grid gap-3">
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Tell Morgan why, so it learns (optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className="field" />
          </label>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(REJECT_REASONS) as RejectReason[]).map((r) => (
              <button key={r} type="button" disabled={pending} onClick={() => act(() => rejectSuggestionAction(s.id, r, note))} className="btn btn-outline !text-sm">
                {REJECT_REASONS[r]}
              </button>
            ))}
            <button type="button" onClick={() => setRefusing(false)} className="min-h-11 px-3 text-sm underline">
              Go back
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {waiting ? (
            <>
              <button type="button" disabled={pending} onClick={() => act(() => approveSuggestionAction(s.id))} aria-label={`${APPROVE_LABEL[s.kind]}: ${s.title}`} className="btn btn-primary !text-sm">
                {pending ? "Saving…" : APPROVE_LABEL[s.kind]}
              </button>
              <button type="button" disabled={pending} onClick={() => setRefusing(true)} aria-label={`No thanks: ${s.title}`} className="btn btn-outline !text-sm">
                No thanks
              </button>
            </>
          ) : (
            <button type="button" disabled={pending} onClick={() => act(() => finishSuggestionAction(s.id))} aria-label={`Done: ${s.title}`} className="btn btn-primary !text-sm">
              {pending ? "Saving…" : "Done"}
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-[#5b1d0e]">
          {error}
        </p>
      )}
    </li>
  );
}
