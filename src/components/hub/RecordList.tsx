"use client";

import { Plus } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { removeRecordAction, saveRecordAction } from "@/app/(hub)/actions";
import { StatusPill } from "@/components/ui/DeskPrimitives";
import { FIELDS, type Field, type FormValues, type RecordKind } from "@/lib/marketing/records";

export interface RecordItem {
  id: string;
  title: string;
  badge?: { text: string; tone: "neutral" | "good" | "warn" | "bad" };
  /** Short facts under the title. */
  facts: string[];
  notes?: Array<{ label: string; text: string }>;
  warning?: string;
  link?: string;
  copyLinks?: Array<{ label: string; url: string }>;
  values: FormValues;
}

function FieldInput({ field: f, value }: { field: Field; value: string | boolean }) {
  if (f.type === "checkbox") {
    return (
      <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
        <input type="checkbox" name={f.name} defaultChecked={value === true || value === "on"} className="h-5 w-5 accent-[#161819]" />
        {f.label}
      </label>
    );
  }
  const common = { name: f.name, defaultValue: String(value), required: f.required, className: "field" };
  const long = f.type === "textarea" || f.type === "urls";
  return (
    <label className={`grid content-start gap-1.5 text-sm ${long ? "sm:col-span-2" : ""}`}>
      <span className="text-muted">
        {f.label}
        {f.required ? "" : " (optional)"}
      </span>
      {f.type === "select" ? (
        <select {...common}>
          {!f.initial && <option value="">Choose…</option>}
          {f.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : long ? (
        <textarea {...common} rows={3} />
      ) : (
        <input
          {...common}
          type={f.type === "date" ? "date" : "text"}
          inputMode={f.type === "number" ? "numeric" : f.type === "money" ? "decimal" : f.type === "url" ? "url" : undefined}
          autoCapitalize={f.type === "url" ? "none" : undefined}
        />
      )}
      {f.hint && <span className="text-xs text-muted">{f.hint}</span>}
    </label>
  );
}

function RecordForm({ kind, item, onDone }: { kind: RecordKind; item: RecordItem | null; onDone: (message: string) => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  // Not a form action: React would clear what was typed when the server turns it down.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError("");
    start(async () => {
      try {
        const result = await saveRecordAction(kind, item?.id ?? null, form);
        if (result.error) setError(result.error);
        else onDone(result.message ?? "Saved.");
      } catch {
        setError("That wasn't saved. Check your connection and try again.");
      }
    });
  };

  return (
    <form onSubmit={submit} className="well grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
      {FIELDS[kind].map((f) => (
        <FieldInput key={f.name} field={f} value={item?.values[f.name] ?? f.initial ?? ""} />
      ))}
      {error && (
        <p role="alert" className="text-sm text-[#5b1d0e] sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => onDone("")} className="btn btn-outline">
          Cancel
        </button>
      </div>
    </form>
  );
}

function CopyLink({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-outline !min-h-9 !px-3 !text-xs"
      onClick={() => {
        navigator.clipboard.writeText(url).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          },
          () => window.prompt("Copy this link:", url)
        );
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

export function RecordList({
  kind,
  items,
  addLabel,
  empty,
  removeWarning,
}: {
  kind: RecordKind;
  items: RecordItem[];
  addLabel: string;
  empty: string;
  removeWarning: string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const [pending, start] = useTransition();

  const done = (message: string) => {
    setEditing(null);
    setNotice(message ? { text: message, bad: false } : null);
  };
  const open = (id: string) => {
    setNotice(null);
    setEditing(id);
  };
  const remove = (item: RecordItem) => {
    if (!window.confirm(`Remove "${item.title}"? ${removeWarning}`)) return;
    start(async () => {
      try {
        const result = await removeRecordAction(kind, item.id);
        setNotice({ text: result.error ?? result.message ?? "Removed.", bad: Boolean(result.error) });
      } catch {
        setNotice({ text: "That wasn't removed. Check your connection and try again.", bad: true });
      }
    });
  };

  return (
    <div className="space-y-3">
      {editing === "new" ? (
        <RecordForm kind={kind} item={null} onDone={done} />
      ) : (
        <button type="button" onClick={() => open("new")} className="btn btn-primary">
          <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          {addLabel}
        </button>
      )}
      <p role="status" className={`text-sm ${notice?.bad ? "text-[#5b1d0e]" : "text-muted"} ${notice ? "" : "sr-only"}`}>
        {notice?.text}
      </p>

      {items.length === 0 && editing !== "new" && <p className="well p-4 text-sm text-muted">{empty}</p>}
      <ul className="grid gap-3">
        {items.map((item) =>
          editing === item.id ? (
            <li key={item.id}>
              <RecordForm kind={kind} item={item} onDone={done} />
            </li>
          ) : (
            <li key={item.id} className="well p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words text-base">{item.title}</h3>
                    {item.badge && <StatusPill tone={item.badge.tone}>{item.badge.text}</StatusPill>}
                  </div>
                  {item.facts.length > 0 && <p className="mt-0.5 break-words text-sm text-muted">{item.facts.join(" · ")}</p>}
                  {item.warning && <p className="mt-1 break-words text-sm text-[#5b1d0e]">{item.warning}</p>}
                  {item.link && (
                    <a href={item.link} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-sm underline">
                      {new URL(item.link).hostname.replace(/^www\./, "")}
                    </a>
                  )}
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => open(item.id)} aria-label={`Edit ${item.title}`} className="btn btn-outline !px-4 !text-sm">
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => remove(item)}
                    aria-label={`Remove ${item.title}`}
                    className="btn btn-outline !px-4 !text-sm"
                  >
                    Remove
                  </button>
                </div>
              </div>
              {item.notes && item.notes.length > 0 && (
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  {item.notes.map((n) => (
                    <div key={n.label}>
                      <dt className="text-xs text-muted">{n.label}</dt>
                      <dd className="whitespace-pre-line break-words">{n.text}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {item.copyLinks && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted">Copy a link for:</span>
                  {item.copyLinks.map((l) => (
                    <CopyLink key={l.label} {...l} />
                  ))}
                </div>
              )}
            </li>
          )
        )}
      </ul>
    </div>
  );
}
