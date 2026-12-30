import { Bell, LogOut, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AvorriaWordmark } from "@/components/brand/AvorriaWordmark";
import { HubNav, type HubNavItem } from "@/components/hub/HubNav";

const NAV_ITEMS: HubNavItem[] = [
  { href: "/admin", label: "Today" },
  { href: "/ask", label: "Ask Morgan" },
  { href: "/intelligence", label: "Intelligence", group: "Research" },
  { href: "/competitors", label: "Competitors", group: "Research" },
  { href: "/search", label: "Search & SEO", group: "Research" },
  { href: "/social", label: "Social", group: "Research" },
  { href: "/industry", label: "Industry Radar", group: "Research" },
  { href: "/campaigns", label: "Campaigns", group: "Growth" },
  { href: "/analytics", label: "Analytics", group: "Growth" },
  { href: "/opportunities", label: "Business Opportunities", group: "Growth" },
  { href: "/settings", label: "Settings" },
];

export function HubShell({
  ownerName,
  unreadAlerts,
  connectedCount,
  totalIntegrations,
  monthlyAiSpendPence,
  monthlyAiCapPence,
  signOutAction,
  children,
}: {
  ownerName: string;
  unreadAlerts: number;
  connectedCount: number;
  totalIntegrations: number;
  monthlyAiSpendPence: number;
  monthlyAiCapPence: number;
  signOutAction: () => Promise<void>;
  children: ReactNode;
}) {
  const spendGbp = (monthlyAiSpendPence / 100).toFixed(2);
  const capGbp = (monthlyAiCapPence / 100).toFixed(0);

  return (
    <div className="flex flex-1 flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-[#161819] focus:px-4 focus:py-2 focus:text-[#f4f4f0]"
      >
        Skip to content
      </a>

      <header className="desk-bar sticky top-0 z-40">
        <div className="mx-auto grid max-w-[1680px] grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:px-6 lg:grid-cols-[auto_1fr_auto]">
          <Link href="/admin" aria-label="Avorria Marketing Intelligence home" className="flex items-center gap-2.5">
            <AvorriaWordmark className="h-[17px]" />
            <span className="hidden rounded-full border border-line px-2 py-0.5 text-[11px] uppercase tracking-wider text-muted sm:inline-block">
              Marketing
            </span>
          </Link>

          <div className="flex items-center gap-2 lg:order-3">
            <Link
              href="/settings?tab=integrations"
              title="Integration health"
              className="hidden items-center gap-1.5 rounded-full border border-line bg-raised px-3 py-1.5 text-xs text-muted transition-colors hover:border-ink sm:inline-flex"
            >
              <span className={`h-2 w-2 rounded-full ${connectedCount > 0 ? "bg-[#55612c]" : "bg-[#c43f12]"}`} />
              <span>
                {connectedCount}/{totalIntegrations} connected
              </span>
            </Link>

            <Link
              href="/settings?tab=cost"
              title="Monthly AI API usage"
              className="hidden items-center gap-1 rounded-full border border-line bg-raised px-3 py-1.5 text-xs text-muted transition-colors hover:border-ink xl:inline-flex"
            >
              <span>AI £{spendGbp} / £{capGbp}</span>
            </Link>

            <Link href="/search" aria-label="Global search" title="Search keywords & intelligence" className="round">
              <Search className="h-[17px] w-[17px]" strokeWidth={1.5} aria-hidden="true" />
            </Link>

            <Link href="/ask" aria-label="Ask Morgan" title="Ask Morgan" className="round">
              <Sparkles className="h-[17px] w-[17px]" strokeWidth={1.5} aria-hidden="true" />
            </Link>

            <Link href="/intelligence" aria-label="Notification centre" title="Alerts & intelligence" className="round relative">
              <Bell className="h-[17px] w-[17px]" strokeWidth={1.5} aria-hidden="true" />
              {unreadAlerts > 0 && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#c43f12] px-1 text-[10px] text-white">
                  {unreadAlerts}
                </span>
              )}
            </Link>

            <div className="ml-1 hidden max-w-[10rem] text-xs leading-tight xl:block">
              <span className="block truncate text-ink">{ownerName}</span>
              <span className="block truncate text-muted">Owner</span>
            </div>

            <form action={signOutAction}>
              <button type="submit" aria-label="Sign out" title="Sign out" className="round">
                <LogOut className="h-[17px] w-[17px]" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </form>
          </div>

          <div className="min-w-0 max-lg:col-span-2 lg:justify-self-center">
            <HubNav items={NAV_ITEMS} />
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full min-w-0 max-w-[1680px] flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}
