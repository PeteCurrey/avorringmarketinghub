"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/(hub)/actions";

/** A button that runs something on the server and says how it went. */
export function ActionButton({
  action,
  label,
  busyLabel,
  ariaLabel,
  refreshAfter = false,
  className = "btn btn-outline !min-h-10 !px-4 !text-sm",
}: {
  action: () => Promise<ActionResult>;
  label: string;
  busyLabel: string;
  ariaLabel?: string;
  /** For long jobs, which leave no room to redraw the page in the same request. */
  refreshAfter?: boolean;
  className?: string;
}) {
  const router = useRouter();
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
              if (refreshAfter) router.refresh();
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
