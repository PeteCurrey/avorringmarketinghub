import Link from "next/link";
import { Card, PageHeader, StatusPill } from "@/components/ui/DeskPrimitives";

export function ModuleFoundationView({
  title,
  subtitle,
  phase,
  capabilities,
}: {
  title: string;
  subtitle: string;
  phase: string;
  capabilities: string[];
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        subtitle={subtitle}
        action={<StatusPill tone="warn">{phase}</StatusPill>}
      />
      <Card title="Module readiness" subtitle="Awaiting additive database migration approval to activate persistent records">
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {capabilities.map((cap) => (
            <li key={cap} className="well p-3.5 text-sm text-ink">
              {cap}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/admin" className="btn btn-outline">
            Back to Command Centre
          </Link>
          <Link href="/settings?tab=integrations" className="btn btn-primary">
            Review Integrations
          </Link>
        </div>
      </Card>
    </div>
  );
}
