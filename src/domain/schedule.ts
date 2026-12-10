export type Frequency = "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";

const MONTHS_PER_STEP = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 } as const;

/**
 * Due date ("YYYY-MM-DD") of the k-th occurrence (0-based) of a bill that starts on `start`.
 * Monthly-style steps keep the start's day of month, clamped to the month's last day (31st -> 28th/30th).
 */
export function occurrenceDate(start: string, frequency: Frequency, k: number): string {
  const [y, m, d] = start.split("-").map(Number);
  if (frequency === "WEEKLY") {
    return new Date(Date.UTC(y, m - 1, d + 7 * k)).toISOString().slice(0, 10);
  }
  const total = m - 1 + MONTHS_PER_STEP[frequency] * k;
  const year = y + Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, lastDay))).toISOString().slice(0, 10);
}
