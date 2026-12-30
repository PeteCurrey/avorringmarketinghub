"use client";

import {
  Activity,
  BarChart3,
  Briefcase,
  ChevronDown,
  Globe,
  House,
  Megaphone,
  Menu,
  Radar,
  Search,
  Settings,
  Share2,
  Sparkles,
  Swords,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export interface HubNavItem {
  href: string;
  label: string;
  group?: string;
  count?: number;
}

const ICONS: Record<string, LucideIcon> = {
  "/admin": House,
  "/ask": Sparkles,
  "/intelligence": Activity,
  "/competitors": Swords,
  "/search": Search,
  "/social": Share2,
  "/industry": Radar,
  "/campaigns": Megaphone,
  "/analytics": BarChart3,
  "/opportunities": Briefcase,
  "/settings": Settings,
  Research: Globe,
  Growth: Megaphone,
};

export function HubNav({ items }: { items: HubNavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const isHere = (item: HubNavItem) =>
    item.href === "/admin" ? pathname === "/admin" : pathname === item.href || pathname.startsWith(`${item.href}/`);

  const topLevel = items.filter((i) => !i.group);
  const groups = [...new Set(items.filter((i) => i.group).map((i) => i.group!))];

  return (
    <nav aria-label="Marketing navigation" className="min-w-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded-card flex min-h-11 w-full items-center gap-3 border border-line bg-raised px-4 lg:hidden"
      >
        {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        <span className="text-sm">{items.find(isHere)?.label ?? "Menu"}</span>
      </button>

      <div
        className={`${
          open ? "grid" : "hidden"
        } rounded-card mt-3 gap-2 max-lg:border max-lg:border-line max-lg:bg-raised max-lg:p-4 lg:mt-0 lg:flex lg:flex-wrap lg:items-center lg:gap-1.5`}
      >
        <ul className="grid gap-1.5 sm:max-lg:grid-cols-2 lg:flex lg:items-center lg:gap-1.5">
          {topLevel.map((item) => {
            const Icon = ICONS[item.href] ?? House;
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={isHere(item) ? "page" : undefined} className="nav-pill">
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.count ? <span className="nav-count">{item.count}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>

        {groups.map((group) => {
          const groupItems = items.filter((i) => i.group === group);
          const groupActive = groupItems.some(isHere);
          const GroupIcon = ICONS[group] ?? Globe;
          return (
            <div key={group} className="nav-group relative">
              <p className="px-2 pt-2 text-xs text-muted lg:hidden">{group}</p>
              <button
                type="button"
                aria-haspopup="true"
                data-here={groupActive ? "true" : undefined}
                className="nav-pill max-lg:hidden"
              >
                <GroupIcon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                <span>{group}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
              </button>
              <div className="nav-drop">
                <ul className="grid gap-1 lg:block">
                  {groupItems.map((item) => {
                    const Icon = ICONS[item.href] ?? House;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={isHere(item) ? "page" : undefined}
                          className="nav-item"
                        >
                          <span className="flex items-center gap-2">
                            <Icon className="h-4 w-4 opacity-75" strokeWidth={1.5} aria-hidden="true" />
                            {item.label}
                          </span>
                          {item.count ? <span className="nav-count">{item.count}</span> : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
