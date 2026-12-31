import { Words } from "@/components/hub/Words";
import { StatusPill } from "@/components/ui/DeskPrimitives";
import { showDateTime } from "@/lib/dates";
import type { TimelineEntry } from "@/lib/marketing/timeline";

export function Timeline({ entries, full = false }: { entries: TimelineEntry[]; full?: boolean }) {
  return (
    <ul className="grid gap-3">
      {entries.map((e) => (
        <li key={e.id} className="well p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <StatusPill>{e.kind}</StatusPill>
            <time dateTime={e.at}>{showDateTime(e.at)}</time>
          </div>
          <h3 className="mt-1.5 break-words text-base">
            {e.url ? (
              <a href={e.url} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4 hover:decoration-ink">
                {e.title}
              </a>
            ) : (
              e.title
            )}
          </h3>
          {full && e.kind === "Competitor" ? (
            <details className="mt-1 text-sm">
              <summary className="min-h-9 cursor-pointer py-1.5 text-muted">See what changed</summary>
              <p className="mt-1 text-xs text-muted">Now says</p>
              <p className="whitespace-pre-line break-words">{e.text}</p>
              {e.removed && (
                <>
                  <p className="mt-3 text-xs text-muted">Used to say</p>
                  <p className="whitespace-pre-line break-words text-muted">{e.removed}</p>
                </>
              )}
            </details>
          ) : (
            e.text &&
            (e.kind === "Report" ? (
              <div className="mt-1 text-sm text-muted">
                <Words text={e.text} />
              </div>
            ) : (
              <p className="mt-1 line-clamp-3 break-words text-sm text-muted">{e.text}</p>
            ))
          )}
        </li>
      ))}
    </ul>
  );
}
