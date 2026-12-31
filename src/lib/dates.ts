export const DAY_MS = 86_400_000;

/** The date in the UK, as YYYY-MM-DD. */
export const ukDate = (d: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" });
const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export const showDate = (value: string): string => DATE.format(new Date(value));
export const showDateTime = (value: string): string => DATE_TIME.format(new Date(value));
