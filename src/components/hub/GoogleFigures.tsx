import Link from "next/link";
import { Bars, Figure } from "@/components/hub/Figures";
import { Card } from "@/components/ui/DeskPrimitives";
import { showDate } from "@/lib/dates";
import type { GoogleState } from "@/lib/google/connection";
import type { SearchFigures, SearchRow } from "@/lib/google/figures";

const Settings = () => (
  <Link href="/settings#accounts" className="underline">
    Settings
  </Link>
);

function Missing({ name, connected, problem }: { name: string; connected: boolean; problem: string | null }) {
  return (
    <p className="well p-4 text-sm text-muted">
      {connected ? (
        <>
          {problem ?? `${name} hasn't been read yet.`} See <Settings />.
        </>
      ) : (
        <>
          Connect Google in <Settings /> to see this.
        </>
      )}
    </p>
  );
}

const span = (f: { from: string; to: string }) => `${showDate(f.from)} to ${showDate(f.to)}`;

export function SearchTable({ rows, heading }: { rows: SearchRow[]; heading: string }) {
  if (rows.length === 0) return <p className="well p-4 text-sm text-muted">Google hasn&apos;t recorded any yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th scope="col" className="py-2 pr-3">{heading}</th>
            <th scope="col" className="py-2 pr-3 text-right">Clicks</th>
            <th scope="col" className="py-2 pr-3 text-right">Shown</th>
            <th scope="col" className="py-2 text-right">Position</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.text} className="border-t border-line align-top">
              <td className="py-2 pr-3 [overflow-wrap:anywhere]">{r.text}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{r.clicks}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{r.shown}</td>
              <td className="py-2 text-right tabular-nums">{r.position}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const path = (url: string) => {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
};

export function SearchCard({ google }: { google: GoogleState }) {
  const f: SearchFigures | null = google.search.figures;
  return (
    <Card title="Google searches" subtitle={f ? `${span(f)}. Google runs about three days behind.` : undefined}>
      {!f ? (
        <Missing name="Search Console" connected={google.connected} problem={google.search.problem} />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Figure label="Clicks to our website" now={f.now.clicks} before={f.before.clicks} />
            <Figure label="Times we were shown" now={f.now.shown} before={f.before.shown} />
            <Figure label="Average position" now={f.now.position ?? 0} before={f.before.position ?? 0} show={(n) => (n === 0 ? "Not shown" : String(n))} />
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <SearchTable heading="What people searched" rows={f.searches.slice(0, 15)} />
            <SearchTable heading="Our page" rows={f.pages.slice(0, 15).map((p) => ({ ...p, text: path(p.text) }))} />
          </div>
        </>
      )}
    </Card>
  );
}

export function VisitsCard({ google }: { google: GoogleState }) {
  const f = google.visits.figures;
  return (
    <Card title="Website visits" subtitle={f ? `${span(f)}. Only counts people who accepted cookies.` : undefined}>
      {!f ? (
        <Missing name="Google Analytics" connected={google.connected} problem={google.visits.problem} />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Figure label="Visits" now={f.now.visits} before={f.before.visits} />
            <Figure label="People" now={f.now.people} before={f.before.people} />
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-base">Where they came from</h3>
              <Bars rows={f.channels} empty="No visits recorded." />
            </div>
            <div>
              <h3 className="mb-3 text-base">Most viewed pages</h3>
              <Bars rows={f.pages.slice(0, 10)} empty="No visits recorded." />
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
