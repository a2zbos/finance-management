import { prisma } from "@/lib/db";
import { addDays, daysBetween } from "@/lib/dates";
import { upcomingBills } from "./bills";
import { IstDate, day } from "./shared";

/** Overdue bills keep reminding for this many days after the due date. */
const OVERDUE_REMINDER_DAYS = 3;

/**
 * Bills to remind about on `today`: from `remindDaysBefore` days before the due date until
 * 3 days after it, excluding paused and snoozed bills. `daysUntilDue` is negative when overdue.
 */
export async function dueBills(userId: string, today: string) {
  IstDate.parse(today);
  const bills = await upcomingBills(userId);
  return bills
    .map((b) => ({ ...b, daysUntilDue: daysBetween(today, b.date) }))
    .filter((b) => b.daysUntilDue <= b.remindDaysBefore && b.daysUntilDue >= -OVERDUE_REMINDER_DAYS)
    .filter((b) => b.snoozedUntil === null || b.snoozedUntil <= today);
}

/** Hides a bill from reminders until tomorrow. Throws NOT_FOUND if it isn't this user's. */
export async function snoozeBill(userId: string, billId: string, today: string) {
  const r = await prisma.bill.updateMany({
    where: { id: billId, userId },
    data: { snoozedUntil: day(addDays(IstDate.parse(today), 1)) },
  });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/**
 * The bills for the pop-up shown when the app opens: due bills the first time this is
 * called on an IST day, then nothing until the next day. Nothing due doesn't use up the day.
 */
export async function reminderPopup(userId: string, today: string) {
  const bills = await dueBills(userId, today);
  if (bills.length === 0) return [];
  const claimed = await prisma.user.updateMany({
    where: { id: userId, OR: [{ reminderShownOn: null }, { reminderShownOn: { not: day(today) } }] },
    data: { reminderShownOn: day(today) },
  });
  return claimed.count === 1 ? bills : [];
}
