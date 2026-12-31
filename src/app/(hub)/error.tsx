"use client";

import { Card } from "@/components/ui/DeskPrimitives";

export default function HubError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card title="This page couldn't be loaded">
      <p className="text-sm text-muted">Nothing you saved has been lost. Check your connection, then try again.</p>
      <button type="button" onClick={reset} className="btn btn-primary mt-4">
        Try again
      </button>
    </Card>
  );
}
