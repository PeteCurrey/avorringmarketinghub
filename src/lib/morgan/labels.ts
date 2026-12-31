import type { RecordKind } from "@/lib/marketing/records";

/** What approving a suggestion adds. A "task" only goes on the to-do list. */
export const RECORD_KINDS = { campaign: "campaigns", opportunity: "opportunities", event: "events", keyword: "keywords", competitor: "competitors", news_feed: "sources" } as const satisfies Record<string, RecordKind>;
export type SuggestionKind = "task" | keyof typeof RECORD_KINDS;

export const APPROVE_LABEL: Record<SuggestionKind, string> = {
  task: "Yes, add to my list",
  campaign: "Yes, add to Campaigns",
  opportunity: "Yes, add to Opportunities",
  event: "Yes, add to Events",
  keyword: "Yes, add to Keywords",
  competitor: "Yes, add to Competitors",
  news_feed: "Yes, add to News feeds",
};

/** The database's own words for why something was turned down. */
export const REJECT_REASONS = { not_relevant: "Not right for us", already_known: "We already knew", incorrect: "It's wrong" } as const;
export type RejectReason = keyof typeof REJECT_REASONS;

export interface Suggestion {
  id: string;
  title: string;
  kind: SuggestionKind;
  action: string;
  view: string;
  facts: Array<{ text: string; url?: string }>;
  estimates: string[];
  draft: string | null;
  details: Record<string, string>;
  score: number | null;
  decision: "pending" | "approved" | "rejected" | "deferred";
  feedback: string | null;
  note: string | null;
  done: boolean;
  createdAt: string;
}
