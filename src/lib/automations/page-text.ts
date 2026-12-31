import crypto from "crypto";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", euro: "€", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
  });
}

const MAX_CHARS = 60_000;

/** The words on a page, one piece of text per line, without code, styling or repeats. */
export function pageText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1\s*>/gi, "\n")
    .replace(/<\/?(a|abbr|b|em|i|small|span|strong|sub|sup|u)\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "\n");
  const lines = decodeEntities(text)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 2);
  return [...new Set(lines)].join("\n").slice(0, MAX_CHARS);
}

export const sha256 = (text: string): string => crypto.createHash("sha256").update(text).digest("hex");

/** Lines that came and went. The same words in a different order is not a change. */
export function textChange(before: string, after: string): { added: string[]; removed: string[] } {
  const old = new Set(before.split("\n"));
  const now = new Set(after.split("\n"));
  return { added: [...now].filter((l) => !old.has(l)), removed: [...old].filter((l) => !now.has(l)) };
}
