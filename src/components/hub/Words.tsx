import { Fragment, type ReactNode } from "react";

/** Web links and links within this app. Anything else stays as plain words. */
function linked(text: string): ReactNode {
  return text.split(/(\[[^\]]+\]\((?:https?:\/\/|\/)[^\s)]*\))/g).map((part, i) => {
    const m = part.match(/^\[([^\]]+)\]\(((?:https?:\/\/|\/(?!\/))[^\s)]*)\)$/);
    if (!m) return <Fragment key={i}>{part.replace(/\*\*([^*]+)\*\*/g, "$1")}</Fragment>;
    const outside = m[2].startsWith("http");
    return (
      <a key={i} href={m[2]} className="underline underline-offset-4" {...(outside ? { target: "_blank", rel: "noreferrer" } : {})}>
        {m[1]}
      </a>
    );
  });
}

/** Morgan's writing: paragraphs, lists and links. Never treated as HTML. */
export function Words({ text }: { text: string }) {
  const blocks: Array<string | string[]> = [];
  for (const line of text.split("\n")) {
    const item = line.match(/^\s*[-•]\s+(.*)/)?.[1];
    const last = blocks.at(-1);
    if (item === undefined) blocks.push(line);
    else if (Array.isArray(last)) last.push(item);
    else blocks.push([item]);
  }
  return (
    <div className="space-y-2 [overflow-wrap:anywhere]">
      {blocks.map((b, i) =>
        Array.isArray(b) ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.map((t, n) => (
              <li key={n}>{linked(t)}</li>
            ))}
          </ul>
        ) : (
          b.trim() && <p key={i}>{linked(b)}</p>
        )
      )}
    </div>
  );
}
