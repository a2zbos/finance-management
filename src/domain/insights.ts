import { z } from "zod";
import { prisma } from "@/lib/db";

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const TOP_EXPENSES = 5;

export const isMonth = (s: string) => Month.safeParse(s).success;

const monthStart = (m: string) => new Date(`${m}-01T00:00:00Z`);
const shift = (m: string, by: number) => {
  const d = monthStart(m);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + by, 1)).toISOString().slice(0, 7);
};

/**
 * Report for one IST calendar month ("YYYY-MM"), worked out on request. Amounts in paise.
 * - perEnvelope: spending vs the previous month; changePct is null when last month was 0.
 * - topExpenses: the 5 largest.
 * - overBudget: envelopes whose balance (all money up to month end, so rollover counts) is negative.
 * - savingsRate: (income − expenses) ÷ income, null when there was no income. Transfers count as neither.
 */
export async function monthlyInsights(userId: string, monthInput: string) {
  const month = Month.parse(monthInput);
  const previousMonth = shift(month, -1);
  const nextMonth = shift(month, 1);
  const [from, to, prevFrom] = [monthStart(month), monthStart(nextMonth), monthStart(previousMonth)];
  const inMonth = { gte: from, lt: to };
  const upToEnd = { lt: to }; // dates are @db.Date, so "before the 1st of next month"

  const [envelopes, spent, prevSpent, top, income, allSpent, allocated, movedIn, movedOut] = await Promise.all([
    prisma.envelope.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    prisma.expense.groupBy({ by: ["envelopeId"], where: { userId, date: inMonth }, _sum: { amount: true } }),
    prisma.expense.groupBy({ by: ["envelopeId"], where: { userId, date: { gte: prevFrom, lt: from } }, _sum: { amount: true } }),
    prisma.expense.findMany({ where: { userId, date: inMonth }, orderBy: [{ amount: "desc" }, { date: "desc" }, { id: "asc" }], take: TOP_EXPENSES }),
    prisma.income.aggregate({ where: { userId, date: inMonth }, _sum: { amount: true } }),
    prisma.expense.groupBy({ by: ["envelopeId"], where: { userId, date: upToEnd }, _sum: { amount: true } }),
    prisma.allocation.groupBy({ by: ["envelopeId"], where: { userId, date: upToEnd }, _sum: { amount: true } }),
    prisma.move.groupBy({ by: ["toEnvelopeId"], where: { userId, date: upToEnd }, _sum: { amount: true } }),
    prisma.move.groupBy({ by: ["fromEnvelopeId"], where: { userId, date: upToEnd }, _sum: { amount: true } }),
  ]);
  /** The summed amount for one envelope id in a groupBy result (0 if it has no rows). */
  const amountFor = <K extends string>(rows: ({ _sum: { amount: number | null } } & Record<K, string | null>)[], key: K, id: string) =>
    rows.find((r) => r[key] === id)?._sum.amount ?? 0;

  const perEnvelope = envelopes
    .map((e) => {
      const now = amountFor(spent, "envelopeId", e.id);
      const before = amountFor(prevSpent, "envelopeId", e.id);
      return { envelopeId: e.id, name: e.name, spent: now, previous: before, change: now - before, changePct: before > 0 ? (now - before) / before : null };
    })
    .filter((e) => e.spent > 0 || e.previous > 0)
    .sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));

  const overBudget = envelopes
    .map((e) => ({
      envelopeId: e.id,
      name: e.name,
      balance: amountFor(allocated, "envelopeId", e.id) + amountFor(movedIn, "toEnvelopeId", e.id) - amountFor(movedOut, "fromEnvelopeId", e.id) - amountFor(allSpent, "envelopeId", e.id),
    }))
    .filter((e) => e.balance < 0);

  const expenses = perEnvelope.reduce((total, e) => total + e.spent, 0);
  const earned = income._sum.amount ?? 0;
  return {
    month,
    previousMonth,
    nextMonth,
    perEnvelope,
    topExpenses: top.map((e) => ({
      id: e.id,
      date: e.date.toISOString().slice(0, 10),
      amount: e.amount,
      note: e.note,
      envelopeName: envelopes.find((v) => v.id === e.envelopeId)?.name ?? "",
    })),
    overBudget,
    income: earned,
    expenses,
    savingsRate: earned > 0 ? (earned - expenses) / earned : null,
  };
}
