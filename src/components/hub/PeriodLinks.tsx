import Link from "next/link";
import { PERIODS, type Period } from "@/lib/marketing/performance";

export function PeriodLinks({ path, current }: { path: string; current: Period }) {
  return (
    <nav aria-label="Period" className="flex gap-1 rounded-full border border-line bg-panel p-1 text-sm">
      {(Object.keys(PERIODS) as Period[]).map((p) => (
        <Link
          key={p}
          href={`${path}?range=${p}`}
          aria-current={current === p ? "page" : undefined}
          className={`inline-flex min-h-9 items-center rounded-full px-3 ${current === p ? "bg-[#161819] text-[#f4f4f0]" : "text-muted hover:text-ink"}`}
        >
          {PERIODS[p]} days
        </Link>
      ))}
    </nav>
  );
}
