import Link from "next/link";
import { Card, IntegrationNotice, PageHeader, StatusPill } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { getCommandCentreSnapshot } from "@/lib/marketing/data";

const TABS = [
  { id: "general", label: "General" },
  { id: "competitors", label: "Competitors" },
  { id: "keywords", label: "Keywords" },
  { id: "sources", label: "Sources" },
  { id: "social", label: "Social" },
  { id: "events", label: "Events" },
  { id: "ai", label: "AI & Morgan" },
  { id: "integrations", label: "Integrations" },
  { id: "automation", label: "Automation" },
  { id: "data", label: "Data Management" },
  { id: "cost", label: "Cost Management" },
] as const;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await requireOwner();
  const { tab = "general" } = await searchParams;
  const activeTab = TABS.some((t) => t.id === tab) ? tab : "general";
  const snapshot = await getCommandCentreSnapshot();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Complete owner control over business geography, integrations, AI permissions, spend caps, automation, and data retention."
      />

      <nav aria-label="Settings sections" className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/settings?tab=${t.id}`}
            aria-current={activeTab === t.id ? "page" : undefined}
            className={`nav-tab ${activeTab === t.id ? "bg-ink/10 text-ink" : ""}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {activeTab === "general" && (
        <Card title="General settings" subtitle="Default geography, timezone, currency, and reporting periods">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="well p-4">
              <p className="text-xs text-muted">Business identity</p>
              <p className="mt-1 text-sm text-ink">Avorria Performance Engineering</p>
            </div>
            <div className="well p-4">
              <p className="text-xs text-muted">Default geography</p>
              <p className="mt-1 text-sm text-ink">United Kingdom (Initial focus: Midlands)</p>
            </div>
            <div className="well p-4">
              <p className="text-xs text-muted">Timezone & currency</p>
              <p className="mt-1 text-sm text-ink">Europe/London · GBP (£)</p>
            </div>
          </div>
        </Card>
      )}

      {activeTab === "integrations" && (
        <Card
          title="External integrations"
          subtitle="Server-side credential status. Providers remain Not connected until authentication and a test request succeed."
        >
          <div className="grid gap-3 md:grid-cols-2">
            {snapshot.integrations.map((int) => (
              <IntegrationNotice
                key={int.provider_key}
                provider={int.display_name}
                status={int.status}
                description={int.last_error ?? `Category: ${int.category}. Configure via Cloudflare Worker secrets.`}
              />
            ))}
          </div>
        </Card>
      )}

      {activeTab === "ai" && (
        <Card title="AI & Morgan governance" subtitle="Server-side OpenAI Responses API configuration, reasoning level, and approval gates">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="well p-4">
              <p className="text-xs text-muted">AI Engine</p>
              <p className="mt-1 text-sm text-ink">OpenAI Responses API (Server-side only)</p>
            </div>
            <div className="well p-4">
              <p className="text-xs text-muted">External action policy</p>
              <p className="mt-1 text-sm text-ink">Owner approval required</p>
            </div>
            <div className="well p-4">
              <p className="text-xs text-muted">Default daily / monthly cap</p>
              <p className="mt-1 text-sm text-ink">£5.00 / day · £50.00 / month</p>
            </div>
          </div>
        </Card>
      )}

      {activeTab === "cost" && (
        <Card title="Cost management" subtitle="OpenAI token usage, API requests, and hard spend caps">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="well p-4">
              <p className="text-xs text-muted">Month-to-date AI spend</p>
              <p className="font-display mt-1 text-2xl">£{(snapshot.monthlyAiSpendPence / 100).toFixed(2)}</p>
            </div>
            <div className="well p-4">
              <p className="text-xs text-muted">Monthly AI cap</p>
              <p className="font-display mt-1 text-2xl">£{(snapshot.monthlyAiCapPence / 100).toFixed(2)}</p>
            </div>
            <div className="well p-4">
              <p className="text-xs text-muted">Cap enforcement</p>
              <div className="mt-2">
                <StatusPill tone="good">Stops non-essential paid jobs</StatusPill>
              </div>
            </div>
          </div>
        </Card>
      )}

      {!["general", "integrations", "ai", "cost"].includes(activeTab) && (
        <Card
          title={TABS.find((t) => t.id === activeTab)?.label ?? "Settings"}
          subtitle="Configuration management for this module"
        >
          <p className="well p-4 text-sm text-muted">
            Full CRUD controls for <strong>{TABS.find((t) => t.id === activeTab)?.label}</strong> will connect to the{" "}
            <code>marketing_*</code> tables as soon as the proposed additive migration is approved.
          </p>
        </Card>
      )}
    </div>
  );
}
