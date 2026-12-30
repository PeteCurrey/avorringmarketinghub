import type { ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-muted sm:text-base">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2.5">{action}</div>}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-card border border-line bg-raised p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-xl">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatusPill({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "good" | "warn" | "bad";
  children: ReactNode;
}) {
  const styles = {
    neutral: "bg-panel text-ink",
    good: "bg-[#dfe6cd] text-[#2f3a12]",
    warn: "bg-[#f3e3c3] text-[#4a3305]",
    bad: "bg-[#f1d3cb] text-[#5b1d0e]",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs ${styles}`}>{children}</span>;
}

export function IntegrationNotice({
  provider,
  status,
  description,
}: {
  provider: string;
  status: "not_configured" | "configured_untested" | "error" | "expired" | "connected";
  description: string;
}) {
  const label = {
    not_configured: "Not connected",
    configured_untested: "Configured (unverified)",
    error: "Connection error",
    expired: "Credentials expired",
    connected: "Connected",
  }[status];

  const tone = status === "connected" ? "good" : status === "error" || status === "expired" ? "bad" : "warn";

  return (
    <div className="well flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="text-sm text-ink">
          <strong>{provider}</strong>
        </p>
        <p className="text-xs text-muted">{description}</p>
      </div>
      <StatusPill tone={tone}>{label}</StatusPill>
    </div>
  );
}
