import { ArrowUpRight, CalendarDays, Sparkles } from "lucide-react";
import Link from "next/link";
import { Card, IntegrationNotice, PageHeader, StatusPill } from "@/components/ui/DeskPrimitives";
import { requireOwner } from "@/lib/auth/owner";
import { getCommandCentreSnapshot } from "@/lib/marketing/data";

function londonGreetingAndTimestamp() {
  const now = new Date();
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hour12: false }).format(now)
  );
  const part = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const formattedDate = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
  return { greeting: `${part}, Pete`, timestamp: `${formattedDate} (UK)` };
}

export default async function CommandCentrePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await requireOwner();
  const { range = "30d" } = await searchParams;
  const snapshot = await getCommandCentreSnapshot();
  const { greeting, timestamp } = londonGreetingAndTimestamp();

  const overviewStats = [
    { label: "Active competitors", value: snapshot.kpis.activeCompetitors, href: "/competitors" },
    { label: "Tracked keywords", value: snapshot.kpis.trackedKeywords, href: "/search" },
    { label: "Active industry sources", value: snapshot.kpis.activeSources, href: "/industry" },
    { label: "Upcoming cycling events", value: snapshot.kpis.upcomingEvents, href: "/industry#events" },
    { label: "New developments (7d)", value: snapshot.kpis.newDevelopments, href: "/industry" },
    { label: "Unread alerts", value: snapshot.kpis.unreadAlerts, href: "/intelligence" },
    { label: "Commercial opportunities", value: snapshot.kpis.commercialOpportunities, href: "/opportunities" },
    { label: "Active automations", value: snapshot.kpis.activeAutomations, href: "/settings?tab=automation" },
  ];

  const gaStatus = snapshot.integrations.find((i) => i.provider_key === "google_analytics")?.status ?? "not_configured";
  const gscStatus = snapshot.integrations.find((i) => i.provider_key === "google_search_console")?.status ?? "not_configured";
  const openaiStatus = snapshot.integrations.find((i) => i.provider_key === "openai")?.status ?? "not_configured";

  return (
    <div className="space-y-6">
      <PageHeader
        title={greeting}
        subtitle={timestamp}
        action={
          <>
            <Link href="/ask" className="btn btn-primary">
              <Sparkles className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              Ask Morgan
            </Link>
            <Link href="/settings?tab=integrations" className="btn btn-outline">
              Integrations
            </Link>
          </>
        }
      />

      {snapshot.migrationPending && (
        <div className="rounded-card border border-[#c43f12]/35 bg-raised p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-ink">
                <strong>Additive marketing schema awaiting owner approval</strong>
              </p>
              <p className="mt-0.5 text-sm text-muted">
                First-party Avorria operational counts are live below; marketing intelligence tables will populate once{" "}
                <code>202612300001_marketing_intelligence_foundation.sql</code> is approved and applied.
              </p>
            </div>
            <StatusPill tone="warn">Migration Pending</StatusPill>
          </div>
        </div>
      )}

      {/* A. Intelligence Overview */}
      <Card title="Intelligence overview" subtitle="Live monitoring coverage across competitors, search, industry, and automation">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {overviewStats.map((stat) => (
            <Link
              key={stat.label}
              href={stat.href}
              className="well flex items-center justify-between gap-3 p-4 transition-colors hover:bg-panel/70"
            >
              <div>
                <p className="text-xs text-muted">{stat.label}</p>
                <p className="font-display mt-1 text-2xl text-ink">{stat.value}</p>
              </div>
              <ArrowUpRight className="h-4 w-4 text-muted" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* B. Marketing Performance */}
        <Card
          className="lg:col-span-7"
          title="Marketing performance"
          subtitle="First-party Avorria bookings combined with connected search & analytics providers"
          action={
            <div className="flex gap-1 rounded-full border border-line bg-panel p-1 text-xs">
              {(["7d", "30d", "90d"] as const).map((r) => (
                <Link
                  key={r}
                  href={`/admin?range=${r}`}
                  className={`rounded-full px-2.5 py-1 ${range === r ? "bg-[#161819] text-[#f4f4f0]" : "text-muted hover:text-ink"}`}
                >
                  {r}
                </Link>
              ))}
            </div>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="well p-4">
              <p className="text-xs text-muted">First-party bookings</p>
              <p className="font-display mt-1 text-2xl">{snapshot.firstPartyPerformance.totalBookings}</p>
              <p className="mt-1 text-[11px] text-muted">Source: Avorria control_records</p>
            </div>
            <div className="well p-4">
              <p className="text-xs text-muted">Open enquiries</p>
              <p className="font-display mt-1 text-2xl">{snapshot.firstPartyPerformance.newEnquiries}</p>
              <p className="mt-1 text-[11px] text-muted">Source: Avorria intake_requests</p>
            </div>
            <div className="well p-4">
              <p className="text-xs text-muted">Active clients</p>
              <p className="font-display mt-1 text-2xl">{snapshot.firstPartyPerformance.activeClients}</p>
              <p className="mt-1 text-[11px] text-muted">Source: Avorria control_records</p>
            </div>
          </div>

          <div className="mt-4 grid gap-3">
            <IntegrationNotice
              provider="Google Analytics 4 (G-9PL99SVQKN)"
              status={gaStatus}
              description="Connect GA4 Data API credentials in Settings to display website sessions, organic traffic, and conversion rates."
            />
            <IntegrationNotice
              provider="Google Search Console"
              status={gscStatus}
              description="Connect Search Console to display search impressions, clicks, and average UK ranking position."
            />
          </div>
        </Card>

        {/* D. Needs Your Attention */}
        <Card className="lg:col-span-5" title="Needs your attention" subtitle="Actionable items, integration health, and approvals">
          <div className="space-y-3">
            <div className="well flex items-start justify-between gap-3 p-4">
              <div>
                <p className="text-sm text-ink">
                  <strong>External providers awaiting credentials</strong>
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {snapshot.integrations.filter((i) => i.status === "not_configured").length} integrations are not yet connected.
                </p>
              </div>
              <Link href="/settings?tab=integrations" className="btn btn-outline !min-h-8 !px-3 !text-xs">
                Configure
              </Link>
            </div>

            <div className="well flex items-start justify-between gap-3 p-4">
              <div>
                <p className="text-sm text-ink">
                  <strong>Automation workflows paused by default</strong>
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  All 12 scheduled workflows remain paused until you enable them in Settings.
                </p>
              </div>
              <Link href="/settings?tab=automation" className="btn btn-outline !min-h-8 !px-3 !text-xs">
                Review
              </Link>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* C. Intelligence Timeline */}
        <Card className="lg:col-span-7" title="Intelligence timeline" subtitle="Chronological stream of competitor, industry, SEO, and opportunity events">
          <p className="well p-4 text-sm text-muted">
            No intelligence developments recorded yet. Add competitors in{" "}
            <Link href="/competitors" className="underline">
              Competitors
            </Link>{" "}
            or RSS/web sources in{" "}
            <Link href="/industry" className="underline">
              Industry Radar
            </Link>{" "}
            to begin collecting verified developments.
          </p>
        </Card>

        {/* E & F. Upcoming Events + Morgan's Daily Briefing */}
        <div className="space-y-6 lg:col-span-5">
          <Card
            title="Morgan's daily briefing"
            subtitle="Evidence-backed summary generated from collected intelligence"
            action={<StatusPill tone={openaiStatus === "connected" ? "good" : "warn"}>{openaiStatus === "connected" ? "OpenAI Ready" : "OpenAI Pending"}</StatusPill>}
          >
            <p className="well p-4 text-sm text-muted">
              Morgan will generate your daily briefing once the additive migration is approved and OpenAI API credentials are verified in Settings.
            </p>
          </Card>

          <Card
            title="Upcoming cycling events"
            subtitle="Trade shows, MTB racing, bike parks, and demo days"
            action={
              <Link href="/industry#events" className="text-xs text-muted underline">
                Calendar
              </Link>
            }
          >
            <div className="well flex items-center gap-3 p-4 text-sm text-muted">
              <CalendarDays className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>No upcoming verified events seeded yet.</span>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
