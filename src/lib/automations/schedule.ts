import { DAY_MS } from "@/lib/dates";

const matches = (part: string, n: number) => part === "*" || Number(part) === n;

/** The next time (UTC) after `after` for a "minute hour day-of-month * day-of-week" schedule. */
export function nextRun(cron: string, after: Date = new Date()): Date {
  const [minute, hour, dayOfMonth, , dayOfWeek] = cron.trim().split(/\s+/);
  for (let i = 0; i <= 32; i++) {
    const day = new Date(after.getTime() + i * DAY_MS);
    day.setUTCHours(Number(hour), Number(minute), 0, 0);
    if (day > after && matches(dayOfMonth, day.getUTCDate()) && matches(dayOfWeek, day.getUTCDay())) return day;
  }
  throw new Error(`Unsupported schedule: ${cron}`);
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function describeSchedule(cron: string): string {
  const [, , dayOfMonth, , dayOfWeek] = cron.trim().split(/\s+/);
  if (dayOfWeek !== "*") return `Every ${DAYS[Number(dayOfWeek)]}`;
  return dayOfMonth === "*" ? "Every day" : "Every month";
}
