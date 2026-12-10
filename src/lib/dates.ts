const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** The IST calendar date ("YYYY-MM-DD") of an instant. */
export function istDate(now: Date): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** "2026-02-01" -> "1 Feb 2026" */
export function formatIstDate(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}
