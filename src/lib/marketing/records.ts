/**
 * What can be added and edited by hand. Shared by the forms and the server, so both agree on
 * what a valid record is.
 */
export type RecordKind = "competitors" | "keywords" | "sources" | "events" | "campaigns" | "opportunities";

export interface Field {
  name: string;
  label: string;
  type: "text" | "url" | "textarea" | "select" | "number" | "money" | "date" | "checkbox" | "urls";
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
  hint?: string;
  /** Used for a new record. */
  initial?: string;
  min?: number;
  max?: number;
}

/** What a form holds: text, or true/false for a tick box. */
export type FormValues = Record<string, string | boolean>;
export type RecordValues = Record<string, string | number | boolean | string[] | null>;

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

export const CAMPAIGN_STATUS: Record<string, string> = {
  draft: "Planned",
  active: "Running",
  paused: "Paused",
  completed: "Finished",
};

export const OPPORTUNITY_STATUS: Record<string, string> = {
  newly_discovered: "New idea",
  researching: "Researching",
  qualified: "Worth pursuing",
  contact_initiated: "Contacted",
  meeting_arranged: "Meeting booked",
  in_progress: "In talks",
  won: "Won",
  lost: "Lost",
  monitoring: "Keep an eye on",
};

export const OPEN_OPPORTUNITY = Object.keys(OPPORTUNITY_STATUS).filter((s) => s !== "won" && s !== "lost");

export const EVENT_STATUS: Record<string, string> = {
  announced: "Date to be confirmed",
  confirmed: "Confirmed",
  postponed: "Postponed",
  cancelled: "Cancelled",
};

const listOf = (...values: string[]) => values.map((value) => ({ value, label: value }));

export const FIELDS: Record<RecordKind, Field[]> = {
  competitors: [
    { name: "name", label: "Name", type: "text", required: true },
    { name: "website", label: "Website", type: "url" },
    {
      name: "pages",
      label: "Pages to watch",
      type: "urls",
      hint: "One web address per line, such as their prices page. Up to 10. We tell you when the words on them change.",
    },
    { name: "location", label: "Where they are", type: "text" },
    { name: "services_summary", label: "What they offer", type: "textarea" },
    { name: "pricing_summary", label: "Their prices", type: "textarea" },
    { name: "key_strengths", label: "What they do well", type: "textarea" },
    { name: "weaknesses", label: "Where we can beat them", type: "textarea" },
    { name: "research_notes", label: "Notes", type: "textarea" },
    { name: "monitoring_active", label: "Watch their pages", type: "checkbox", initial: "on" },
  ],
  keywords: [
    { name: "keyword", label: "Search phrase", type: "text", required: true, hint: "What someone would type into Google." },
    { name: "geographic_target", label: "Area", type: "text", required: true, initial: "UK" },
    {
      name: "current_ranking",
      label: "Our position on Google",
      type: "number",
      min: 1,
      max: 1000,
      hint: "Look it up in a private window. Leave blank if we don't show.",
    },
    { name: "target_url", label: "Our page for it", type: "url" },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
  sources: [
    { name: "name", label: "Name", type: "text", required: true },
    { name: "rss_url", label: "RSS feed address", type: "url", required: true, hint: "Not the website's normal address. It often ends in /feed or /rss." },
    {
      name: "monitoring_category",
      label: "Type of news",
      type: "select",
      required: true,
      options: listOf("Bike trade", "Mountain biking", "Road cycling", "E-bikes", "Local news", "Manufacturers", "Other"),
    },
    { name: "enabled", label: "Collect from this feed", type: "checkbox", initial: "on" },
  ],
  events: [
    { name: "name", label: "Event", type: "text", required: true },
    { name: "start_date", label: "Starts", type: "date", required: true },
    { name: "end_date", label: "Ends", type: "date" },
    {
      name: "event_category",
      label: "Type",
      type: "select",
      required: true,
      options: listOf("Race or sportive", "Trade show", "Demo day", "Club ride", "Bike park", "Community event", "Other"),
    },
    { name: "status", label: "Status", type: "select", required: true, options: options(EVENT_STATUS), initial: "confirmed" },
    { name: "location", label: "Where", type: "text" },
    { name: "organiser", label: "Organiser", type: "text" },
    { name: "official_url", label: "Website", type: "url" },
    { name: "recommended_actions", label: "What we want to do there", type: "textarea" },
  ],
  campaigns: [
    { name: "name", label: "Name", type: "text", required: true },
    { name: "status", label: "Status", type: "select", required: true, options: options(CAMPAIGN_STATUS), initial: "draft" },
    { name: "objective", label: "What it's for", type: "textarea" },
    { name: "target_audience", label: "Who it's aimed at", type: "text" },
    { name: "start_date", label: "Starts", type: "date" },
    { name: "end_date", label: "Ends", type: "date" },
    { name: "budget_pence", label: "Budget (£)", type: "money" },
  ],
  opportunities: [
    { name: "organisation", label: "Organisation", type: "text", required: true },
    { name: "status", label: "Stage", type: "select", required: true, options: options(OPPORTUNITY_STATUS), initial: "newly_discovered" },
    {
      name: "opportunity_category",
      label: "Type",
      type: "select",
      required: true,
      options: listOf("Bike fleet", "Bike park or trail centre", "Employer", "Cycle to Work provider", "Insurer", "Club", "Event", "Supplier or brand", "Other"),
    },
    { name: "industry", label: "What they do", type: "text", required: true },
    { name: "discovery_source", label: "How we found them", type: "text", required: true },
    { name: "location", label: "Where they are", type: "text" },
    { name: "website", label: "Website", type: "url" },
    { name: "potential_service", label: "What we could do for them", type: "textarea" },
    { name: "estimated_value_pence", label: "Rough value a year (£)", type: "money" },
    { name: "recommended_next_action", label: "Next step", type: "text" },
    { name: "next_follow_up_date", label: "Do it by", type: "date" },
    { name: "outcome_notes", label: "Notes", type: "textarea" },
  ],
};

const MAX_TEXT = 300;
const MAX_LONG = 4000;
const MAX_PAGES = 10;
/** The largest whole number the database columns take. */
const MAX_INT = 2_147_483_647;

/** A full public web address, or null. Adds https:// if it's missing. */
export function publicUrl(raw: string): string | null {
  const text = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const host = url.hostname;
  const isPublic = /^(?!.*\.(local|internal|localhost)$)([a-z\d-]+\.)+[a-z][a-z\d-]*$/i.test(host);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port || !isPublic) return null;
  url.hash = "";
  return url.toString();
}

export function parseRecord(kind: RecordKind, form: FormData): { values: RecordValues } | { error: string } {
  const values: RecordValues = {};
  for (const f of FIELDS[kind]) {
    if (f.type === "checkbox") {
      values[f.name] = form.get(f.name) === "on";
      continue;
    }
    const entry = form.get(f.name);
    const raw = typeof entry === "string" ? entry.trim() : "";
    if (!raw) {
      if (f.required) return { error: `Fill in "${f.label}".` };
      values[f.name] = f.type === "urls" ? [] : null;
      continue;
    }

    switch (f.type) {
      case "url": {
        const url = publicUrl(raw);
        if (!url) return { error: `"${f.label}" isn't a full web address.` };
        values[f.name] = url;
        break;
      }
      case "urls": {
        const lines = raw.split(/\s+/);
        const urls = lines.map(publicUrl);
        const wrong = urls.findIndex((u) => !u);
        if (wrong >= 0) return { error: `"${lines[wrong]}" isn't a full web address.` };
        const unique = [...new Set(urls as string[])];
        if (unique.length > MAX_PAGES) return { error: `Watch up to ${MAX_PAGES} pages.` };
        values[f.name] = unique;
        break;
      }
      case "number": {
        const n = Number(raw);
        if (!Number.isInteger(n) || n < (f.min ?? 0) || n > (f.max ?? MAX_INT)) return { error: `Check the number in "${f.label}".` };
        values[f.name] = n;
        break;
      }
      case "money": {
        const pence = Math.round(Number(raw.replace(/[£,\s]/g, "")) * 100);
        if (!Number.isFinite(pence) || pence < 0 || pence > MAX_INT) return { error: `Check the amount in "${f.label}".` };
        values[f.name] = pence;
        break;
      }
      case "date": {
        const date = new Date(`${raw}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
          return { error: `Check the date in "${f.label}".` };
        }
        values[f.name] = raw;
        break;
      }
      case "select":
        if (!f.options?.some((o) => o.value === raw)) return { error: `Choose an option for "${f.label}".` };
        values[f.name] = raw;
        break;
      default: {
        const limit = f.type === "textarea" ? MAX_LONG : MAX_TEXT;
        if (raw.length > limit) return { error: `"${f.label}" is too long. Keep it under ${limit} characters.` };
        values[f.name] = raw;
      }
    }
  }

  if (typeof values.start_date === "string" && typeof values.end_date === "string" && values.end_date < values.start_date) {
    return { error: "The end date is before the start date." };
  }
  return { values };
}

/** A saved row, as the form shows it. */
export function toFormValues(kind: RecordKind, row: Record<string, unknown>): FormValues {
  return Object.fromEntries(
    FIELDS[kind].map((f) => {
      const v = row[f.name];
      if (f.type === "checkbox") return [f.name, Boolean(v)];
      if (v === null || v === undefined) return [f.name, ""];
      if (f.type === "money") return [f.name, (Number(v) / 100).toFixed(2)];
      if (f.type === "urls") return [f.name, (v as string[]).join("\n")];
      return [f.name, String(v)];
    })
  );
}

/** The short code a campaign's links carry. */
export const campaignCode = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z\d]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "campaign";

export const LINK_PLACES: Array<{ label: string; source: string; medium: string }> = [
  { label: "Facebook", source: "facebook", medium: "social" },
  { label: "Instagram", source: "instagram", medium: "social" },
  { label: "Email", source: "email", medium: "email" },
  { label: "Google Ads", source: "google", medium: "cpc" },
  { label: "Flyer or QR code", source: "flyer", medium: "print" },
  { label: "Partner's website", source: "partner", medium: "referral" },
];

export function campaignLink(code: string, place: { source: string; medium: string }): string {
  const url = new URL("https://www.avorria.com/");
  url.searchParams.set("utm_source", place.source);
  url.searchParams.set("utm_medium", place.medium);
  url.searchParams.set("utm_campaign", code);
  return url.toString();
}
