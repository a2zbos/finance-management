import { prisma } from "@/lib/db";
import { daysBetween } from "@/lib/dates";
import { setBillPaused } from "./bills";
import { IstDate, day } from "./shared";

const REVIEW_EVERY_DAYS = 90;
const SUBSCRIPTIONS_ENVELOPE = "subscriptions";
const PAYMENTS_PER_YEAR = { WEEKLY: 52, MONTHLY: 12, QUARTERLY: 4, YEARLY: 1 } as const;

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Throws NOT_FOUND if the bill isn't this user's. */
export async function setSubscriptionFlag(userId: string, billId: string, isSubscription: boolean) {
  const r = await prisma.bill.updateMany({ where: { id: billId, userId }, data: { isSubscription } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/**
 * "Still using this?" answer. Keep stamps today as the review date; Cancel also pauses the bill.
 * Throws NOT_FOUND if the bill isn't this user's.
 */
export async function reviewSubscription(userId: string, billId: string, answer: "keep" | "cancel", today: string) {
  if (answer === "cancel") await setBillPaused(userId, billId, true, today);
  const r = await prisma.bill.updateMany({ where: { id: billId, userId }, data: { lastReviewedOn: day(IstDate.parse(today)) } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/**
 * Subscriptions = bills in the "Subscriptions" envelope or flagged as subscriptions. Costs are in paise, from the
 * latest payment (else the bill's estimate). A paused (cancelled) one is listed but left out of the totals and never due for review.
 * `reviewDue`: 90+ days since lastReviewedOn (or, for older bills with none, since the bill began being tracked).
 * `priceChange`: the latest payment differs from the one before it.
 */
export async function listSubscriptions(userId: string, today: string) {
  const bills = await prisma.bill.findMany({
    where: { userId, OR: [{ isSubscription: true }, { envelope: { name: { equals: SUBSCRIPTIONS_ENVELOPE, mode: "insensitive" } } }] },
    include: { expenses: { where: { occurrence: { not: null } }, orderBy: { occurrence: "desc" }, take: 2, select: { amount: true } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const items = bills.map((b) => {
    const [latest, previous] = b.expenses;
    const amount = latest?.amount ?? b.amount; // what you last paid, else the estimate
    const yearlyCost = amount * PAYMENTS_PER_YEAR[b.frequency];
    const lastReviewedOn = b.lastReviewedOn ? iso(b.lastReviewedOn) : null;
    return {
      billId: b.id,
      name: b.name,
      frequency: b.frequency,
      amount,
      flagged: b.isSubscription,
      yearlyCost,
      monthlyCost: Math.round(yearlyCost / 12),
      paused: b.paused,
      lastReviewedOn,
      reviewDue: !b.paused && daysBetween(lastReviewedOn ?? iso(b.activeFrom), today) >= REVIEW_EVERY_DAYS,
      priceChange: latest && previous && latest.amount !== previous.amount ? { from: previous.amount, to: latest.amount } : null,
    };
  });
  const yearlyTotal = items.reduce((sum, i) => sum + (i.paused ? 0 : i.yearlyCost), 0);
  return { items, yearlyTotal, monthlyTotal: Math.round(yearlyTotal / 12) };
}
