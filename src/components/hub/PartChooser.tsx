"use client";

import { useState } from "react";
import { choosePartAction } from "@/app/(hub)/actions";
import { ActionButton } from "@/components/hub/ActionButton";
import type { Choice } from "@/lib/google/figures";

/** Picks which website or property to read. */
export function PartChooser({ part, label, options, chosen }: { part: "search" | "visits"; label: string; options: Choice[]; chosen: string | null }) {
  const [id, setId] = useState(chosen ?? "");
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 flex-1 basis-60 gap-1.5 text-sm">
        <span className="text-muted">{label}</span>
        <select value={id} onChange={(e) => setId(e.target.value)} className="field">
          {!chosen && <option value="">Choose…</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      {id && id !== chosen && <ActionButton action={choosePartAction.bind(null, part, id)} label="Use this one" busyLabel="Reading…" />}
    </div>
  );
}
