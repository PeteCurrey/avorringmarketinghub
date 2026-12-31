import type { Tally } from "@/lib/marketing/performance";

export function Figure({ label, now, before, show = String }: { label: string; now: number; before: number; show?: (n: number) => string }) {
  return (
    <div className="well p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="font-display mt-1 text-2xl">{show(now)}</p>
      <p className="mt-1 text-xs text-muted">{show(before)} in the period before</p>
    </div>
  );
}

export function Bars({ rows, empty }: { rows: Tally[]; empty: string }) {
  if (rows.length === 0) return <p className="well p-4 text-sm text-muted">{empty}</p>;
  const most = Math.max(...rows.map((r) => r.count));
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="min-w-0 break-words">{r.label}</span>
            <span className="tabular-nums">{r.count}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-panel">
            <div className="h-2 rounded-full bg-accent" style={{ width: `${(r.count / most) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
