"use client";

import {
  Activity,
  BarChart3,
  Briefcase,
  House,
  Megaphone,
  Menu,
  Radar,
  Search,
  Settings,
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
}

const ICONS: Record<string, LucideIcon> = {
  "/admin": House,
  "/morgan": Sparkles,
  "/intelligence": Activity,
  "/competitors": Swords,
  "/search": Search,
  "/industry": Radar,
  "/campaigns": Megaphone,
  "/analytics": BarChart3,
  "/opportunities": Briefcase,
  "/settings": Settings,
};

export function HubNav({ items }: { items: HubNavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const isHere = (item: HubNavItem) =>
    item.href === "/admin" ? pathname === "/admin" : pathname === item.href || pathname.startsWith(`${item.href}/`);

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
        <ul className="grid gap-1.5 sm:max-lg:grid-cols-2 lg:flex lg:flex-wrap lg:items-center lg:justify-center lg:gap-1.5 lg:max-2xl:!gap-1">
          {items.map((item) => {
            const Icon = ICONS[item.href] ?? House;
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={isHere(item) ? "page" : undefined} className="nav-pill lg:max-2xl:!px-2.5 lg:max-2xl:!text-[13px]">
                  <Icon className="h-4 w-4 shrink-0 lg:hidden 2xl:block" strokeWidth={1.5} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
