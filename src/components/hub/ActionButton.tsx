"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/(hub)/actions";

/** A button that runs something on the server and says how it went. */
export function ActionButton({
  action,
  label,
  busyLabel,
  ariaLabel,
  className = "btn btn-outline !min-h-10 !px-4 !text-sm",
}: {
  action: () => Promise<ActionResult>;
  label: string;
  busyLabel: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult>({});
  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-label={ariaLabel}
        className={className}
        onClick={() =>
          start(async () => {
            setResult({});
            try {
              setResult(await action());
            } catch {
              setResult({ error: "That didn't work. Check your connection and try again." });
            }
          })
        }
      >
        {pending ? busyLabel : label}
      </button>
      {(result.error || result.message) && (
        <p role="status" className={`w-full break-words text-sm ${result.error ? "text-[#5b1d0e]" : "text-muted"}`}>
          {result.error ?? result.message}
        </p>
      )}
    </>
  );
}
