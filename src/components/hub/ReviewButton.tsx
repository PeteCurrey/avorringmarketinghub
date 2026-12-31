"use client";

import { runAutomationAction, startMorganAction } from "@/app/(hub)/actions";
import { ActionButton } from "@/components/hub/ActionButton";

const MORGAN_DAILY = "daily-morgan-briefing";

/** Starts a review. The first press also switches on the ones Morgan does alone. */
export function ReviewButton({ on }: { on: boolean }) {
  return (
    <ActionButton
      action={async () => {
        const started = on ? {} : await startMorganAction();
        return started.error ? started : runAutomationAction(MORGAN_DAILY);
      }}
      label={on ? "Do a review now" : "Put Morgan to work"}
      busyLabel="Morgan is working. This can take a few minutes…"
      refreshAfter
      className={on ? undefined : "btn btn-primary"}
    />
  );
}
