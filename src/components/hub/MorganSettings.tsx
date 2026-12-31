"use client";

import { useState, useTransition, type FormEvent } from "react";
import { saveMorganAction, type ActionResult } from "@/app/(hub)/actions";

export function MorganSettings({ instructions, model, models, daily, monthly }: { instructions: string; model: string; models: Array<{ id: string; label: string }>; daily: string; monthly: string }) {
  const [result, setResult] = useState<ActionResult>({});
  const [pending, start] = useTransition();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    start(async () => {
      setResult({});
      try {
        setResult(await saveMorganAction(form));
      } catch {
        setResult({ error: "That wasn't saved. Check your connection and try again." });
      }
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
      <label className="grid gap-1.5 text-sm sm:col-span-3">
        <span className="text-muted">What Morgan should know and keep in mind</span>
        <textarea name="instructions" defaultValue={instructions} rows={10} maxLength={20000} className="field" />
        <span className="text-xs text-muted">Morgan reads this before every answer. Paste in anything you wrote for Morgan before, such as goals, tone, target customers or things to avoid.</span>
      </label>
      <label className="grid content-start gap-1.5 text-sm">
        <span className="text-muted">OpenAI model</span>
        <select name="model" defaultValue={model} className="field">
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid content-start gap-1.5 text-sm">
        <span className="text-muted">Most to spend a day (£)</span>
        <input name="daily" inputMode="decimal" required defaultValue={daily} className="field" />
      </label>
      <label className="grid content-start gap-1.5 text-sm">
        <span className="text-muted">Most to spend a month (£)</span>
        <input name="monthly" inputMode="decimal" required defaultValue={monthly} className="field" />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : "Save"}
        </button>
        {(result.error || result.message) && (
          <p role="status" className={`text-sm ${result.error ? "text-[#5b1d0e]" : "text-muted"}`}>
            {result.error ?? result.message}
          </p>
        )}
      </div>
    </form>
  );
}
