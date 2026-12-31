import { Bell, LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AvorriaWordmark } from "@/components/brand/AvorriaWordmark";
import { HubNav, type HubNavItem } from "@/components/hub/HubNav";

const NAV_ITEMS: HubNavItem[] = [
  { href: "/admin", label: "Today" },
  { href: "/morgan", label: "Morgan" },
  { href: "/intelligence", label: "Updates" },
  { href: "/analytics", label: "Analytics" },
  { href: "/competitors", label: "Competitors" },
  { href: "/search", label: "Keywords" },
  { href: "/industry", label: "Industry" },
  { href: "/campaigns", label: "Campaigns" },
  { href: "/opportunities", label: "Opportunities" },
  { href: "/settings", label: "Settings" },
];

export function HubShell({
  ownerName,
  unreadAlerts,
  signOutAction,
  children,
}: {
  ownerName: string;
  unreadAlerts: number;
  signOutAction: () => Promise<void>;
  children: ReactNode;
}) {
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
          <Link href="/admin" aria-label="Avorria Marketing home" className="flex items-center gap-2.5">
            <AvorriaWordmark className="h-[17px]" />
            <span className="hidden rounded-full border border-line px-2 py-0.5 text-[11px] uppercase tracking-wider text-muted sm:inline-block">
              Marketing
            </span>
          </Link>

          <div className="flex items-center gap-2 lg:order-3">
            <Link href="/intelligence" aria-label={unreadAlerts > 0 ? `Updates, ${unreadAlerts} unread` : "Updates"} title="Updates" className="round relative">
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
