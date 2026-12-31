import { publicUrl } from "@/lib/marketing/records";
import { decodeEntities } from "@/lib/automations/page-text";

export interface FeedItem {
  title: string;
  url: string;
  publishedAt: string | null;
  summary: string;
}

function tag(block: string, ...names: string[]): string {
  for (const name of names) {
    const found = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}\\s*>`, "i").exec(block)?.[1];
    if (found) {
      // Feeds may hold their HTML in CDATA or as entities, so decode, strip the tags, then decode what's left.
      const raw = found.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
      return decodeEntities(decodeEntities(raw).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
    }
  }
  return "";
}

/** An Atom link is an attribute, and the article's own is the one with no rel, or rel="alternate". */
function atomLink(block: string): string {
  const links = block.match(/<link\b[^>]*>/gi) ?? [];
  const own = links.find((l) => !/\brel=/i.test(l) || /\brel=["']alternate["']/i.test(l));
  return decodeEntities(/\bhref=["']([^"']+)["']/i.exec(own ?? "")?.[1] ?? "");
}

/** Without the tracking codes, so the same article is only ever saved once. */
function canonical(raw: string): string | null {
  const url = publicUrl(raw.trim());
  if (!url) return null;
  const clean = new URL(url);
  [...clean.searchParams.keys()].filter((k) => /^(utm_|fbclid|gclid|mc_)/i.test(k)).forEach((k) => clean.searchParams.delete(k));
  return clean.toString();
}

/** Reads RSS and Atom. Null means it isn't a feed at all. */
export function parseFeed(xml: string, limit = 30): FeedItem[] | null {
  if (!/<(rss|feed|rdf:RDF)\b/i.test(xml)) return null;
  const blocks = xml.match(/<(item|entry)\b[\s\S]*?<\/\1\s*>/gi) ?? [];
  const items = new Map<string, FeedItem>();
  for (const block of blocks.slice(0, limit)) {
    const title = tag(block, "title");
    const url = canonical(tag(block, "link") || atomLink(block));
    if (!title || !url) continue;
    const date = Date.parse(tag(block, "pubDate", "published", "dc:date", "updated"));
    items.set(url, {
      title: title.slice(0, 300),
      url,
      publishedAt: Number.isNaN(date) ? null : new Date(date).toISOString(),
      summary: tag(block, "description", "summary", "content").slice(0, 500),
    });
  }
  return [...items.values()];
}
