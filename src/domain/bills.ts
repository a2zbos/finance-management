import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { occurrenceDate, type Frequency } from "./schedule";
import { IstDate, Paise, day, requireOwned } from "./shared";

const BillInput = z.object({
  name: z.string().trim().min(1).max(60),
  amount: Paise, // estimate; the actual amount is entered when paying
  envelopeId: z.string(),
  accountId: z.string(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"]),
  startDate: IstDate, // first due date; later dates keep its day of month / weekday
  endDate: IstDate.nullish(),
  maxPayments: z.number().int().positive().nullish(),
  remindDaysBefore: z.number().int().min(0).max(60).default(3),
}).refine((b) => !b.endDate || b.endDate >= b.startDate, "end date before start date");
const PayInput = z.object({
  billId: z.string(),
  occurrence: z.number().int().min(0),
  paidOn: IstDate,
  amount: Paise.optional(),
});

export type BillInputType = z.input<typeof BillInput>;
export type PayInputType = z.input<typeof PayInput>;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const later = (a: string, b: string) => (a > b ? a : b);
const MAX_OCCURRENCES = 10_000; // safety bound for the search below

type BillRow = {
  startDate: Date; frequency: Frequency; endDate: Date | null; maxPayments: number | null; activeFrom: Date;
};

/** The date of occurrence k, or null if the bill has ended before it (end date or payment count). */
function validOccurrenceDate(b: BillRow, k: number): string | null {
  if (b.maxPayments !== null && k >= b.maxPayments) return null;
  const date = occurrenceDate(iso(b.startDate), b.frequency, k);
  if (b.endDate && date > iso(b.endDate)) return null;
  return date;
}

export function listBills(userId: string) {
  return prisma.bill.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
}

/** Throws NOT_FOUND if the envelope or account isn't this user's. A start date before `today` is tracked from today's cycle. */
export async function createBill(userId: string, input: BillInputType, today: string) {
  const d = BillInput.parse(input);
  await requireOwned(userId, [d.accountId], [d.envelopeId]);
  return prisma.bill.create({
    data: {
      ...d,
      userId,
      startDate: day(d.startDate),
      endDate: d.endDate ? day(d.endDate) : null,
      activeFrom: day(later(d.startDate, IstDate.parse(today))),
      lastReviewedOn: day(IstDate.parse(today)), // starts the 90-day subscription review clock
    },
  });
}

/** Throws NOT_FOUND, or SCHEDULE_LOCKED if start date or frequency change after a payment. */
export async function updateBill(userId: string, id: string, input: BillInputType) {
  const d = BillInput.parse(input);
  await requireOwned(userId, [d.accountId], [d.envelopeId]);
  const bill = await prisma.bill.findFirst({ where: { id, userId }, include: { _count: { select: { expenses: true } } } });
  if (!bill) throw new Error("NOT_FOUND");
  // Paid occurrences are stored by index, so the schedule can't change once any have been paid.
  if (bill._count.expenses > 0 && (d.startDate !== iso(bill.startDate) || d.frequency !== bill.frequency)) {
    throw new Error("SCHEDULE_LOCKED");
  }
  await prisma.bill.update({
    where: { id },
    data: {
      ...d,
      startDate: day(d.startDate),
      endDate: d.endDate ? day(d.endDate) : null,
      activeFrom: day(later(iso(bill.activeFrom), d.startDate)),
    },
  });
}

/** Pausing stops new occurrences. Resuming skips whatever fell due while paused. Throws NOT_FOUND. */
export async function setBillPaused(userId: string, id: string, paused: boolean, today: string) {
  const bill = await prisma.bill.findFirst({ where: { id, userId } });
  if (!bill) throw new Error("NOT_FOUND");
  await prisma.bill.update({
    where: { id },
    data: paused ? { paused } : { paused, activeFrom: day(later(iso(bill.activeFrom), IstDate.parse(today))) },
  });
}

/** Deletes the bill; expenses it already produced stay. Throws NOT_FOUND. */
export async function deleteBill(userId: string, id: string) {
  const r = await prisma.bill.deleteMany({ where: { id, userId } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** For each active (unpaused) bill, its earliest unpaid occurrence, soonest first. Overdue ones come first. */
export async function upcomingBills(userId: string) {
  const bills = await prisma.bill.findMany({
    where: { userId, paused: false },
    include: { expenses: { where: { occurrence: { not: null } }, select: { occurrence: true } } },
  });
  const out = [];
  for (const b of bills) {
    const paid = new Set(b.expenses.map((e) => e.occurrence));
    for (let k = 0; k < MAX_OCCURRENCES; k++) {
      const date = validOccurrenceDate(b, k);
      if (date === null) break;
      if (date < iso(b.activeFrom) || paid.has(k)) continue;
      out.push({
        billId: b.id, name: b.name, amount: b.amount, envelopeId: b.envelopeId, accountId: b.accountId,
        remindDaysBefore: b.remindDaysBefore, snoozedUntil: b.snoozedUntil ? iso(b.snoozedUntil) : null, occurrence: k, date,
      });
      break;
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/**
 * Pays one occurrence: records an expense on the bill's envelope and account, dated `paidOn`,
 * for `amount` (default the estimate). Throws NOT_FOUND, INVALID_OCCURRENCE or ALREADY_PAID.
 */
export async function markBillPaid(userId: string, input: PayInputType) {
  const d = PayInput.parse(input);
  const bill = await prisma.bill.findFirst({ where: { id: d.billId, userId } });
  if (!bill) throw new Error("NOT_FOUND");
  if (validOccurrenceDate(bill, d.occurrence) === null) throw new Error("INVALID_OCCURRENCE");
  try {
    return await prisma.expense.create({
      data: {
        userId,
        accountId: bill.accountId,
        envelopeId: bill.envelopeId,
        amount: d.amount ?? bill.amount,
        date: day(d.paidOn),
        note: bill.name,
        billId: bill.id,
        occurrence: d.occurrence,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new Error("ALREADY_PAID");
    throw e;
  }
}
