"use client";

import { useState } from "react";

export function CopyButton({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-outline !min-h-9 !px-3 !text-xs"
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          },
          () => window.prompt("Copy this:", text)
        );
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}
