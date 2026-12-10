import { z } from "zod";
import { prisma } from "@/lib/db";
import { IstDate, Paise, day, requireOwned } from "./shared";

const Note = z.string().trim().max(200).optional();

const ExpenseInput = z.object({
  accountId: z.string(),
  envelopeId: z.string(),
  amount: Paise,
  date: IstDate,
  note: Note,
});
const TransferInput = z
  .object({ fromAccountId: z.string(), toAccountId: z.string(), amount: Paise, date: IstDate, note: Note })
  .refine((t) => t.fromAccountId !== t.toAccountId, "same account");

export type ExpenseInputType = z.input<typeof ExpenseInput>;
export type TransferInputType = z.input<typeof TransferInput>;

/** Throws NOT_FOUND if the account or envelope isn't this user's. An expense is saved even if the envelope is short. */
export async function recordExpense(userId: string, input: ExpenseInputType) {
  const d = ExpenseInput.parse(input);
  await requireOwned(userId, [d.accountId], [d.envelopeId]);
  return prisma.expense.create({ data: { ...d, userId, date: day(d.date) } });
}

/** Throws NOT_FOUND if the expense, account or envelope isn't this user's. */
export async function editExpense(userId: string, id: string, input: ExpenseInputType) {
  const d = ExpenseInput.parse(input);
  await requireOwned(userId, [d.accountId], [d.envelopeId]);
  const r = await prisma.expense.updateMany({ where: { id, userId }, data: { ...d, date: day(d.date) } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** Throws NOT_FOUND if the expense isn't this user's. */
export async function deleteExpense(userId: string, id: string) {
  const r = await prisma.expense.deleteMany({ where: { id, userId } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** Moves money between two accounts (e.g. paying a card bill). Not spending; envelopes untouched. */
export async function recordTransfer(userId: string, input: TransferInputType) {
  const d = TransferInput.parse(input);
  await requireOwned(userId, [d.fromAccountId, d.toAccountId]);
  return prisma.transfer.create({ data: { ...d, userId, date: day(d.date) } });
}

/** Opening balance + income − expenses − transfers out + transfers in, in paise. A card owing money is negative. */
export async function accountBalances(userId: string) {
  const [accounts, spent, out, inn, earned] = await Promise.all([
    prisma.account.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    prisma.expense.groupBy({ by: ["accountId"], where: { userId }, _sum: { amount: true } }),
    prisma.transfer.groupBy({ by: ["fromAccountId"], where: { userId }, _sum: { amount: true } }),
    prisma.transfer.groupBy({ by: ["toAccountId"], where: { userId }, _sum: { amount: true } }),
    prisma.income.groupBy({ by: ["accountId"], where: { userId }, _sum: { amount: true } }),
  ]);
  return accounts.map((a) => ({
    id: a.id,
    balance:
      a.openingBalance +
      (earned.find((s) => s.accountId === a.id)?._sum.amount ?? 0) -
      (spent.find((s) => s.accountId === a.id)?._sum.amount ?? 0) -
      (out.find((s) => s.fromAccountId === a.id)?._sum.amount ?? 0) +
      (inn.find((s) => s.toAccountId === a.id)?._sum.amount ?? 0),
  }));
}

/** Envelope balance in paise, all time (so leftovers roll over): allocated + moved in − moved out − spent. May be negative. */
export async function envelopeBalances(userId: string) {
  const [envelopes, spent, allocated, movedOut, movedIn] = await Promise.all([
    prisma.envelope.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    prisma.expense.groupBy({ by: ["envelopeId"], where: { userId }, _sum: { amount: true } }),
    prisma.allocation.groupBy({ by: ["envelopeId"], where: { userId }, _sum: { amount: true } }),
    prisma.move.groupBy({ by: ["fromEnvelopeId"], where: { userId }, _sum: { amount: true } }),
    prisma.move.groupBy({ by: ["toEnvelopeId"], where: { userId }, _sum: { amount: true } }),
  ]);
  return envelopes.map((e) => ({
    id: e.id,
    balance:
      (allocated.find((s) => s.envelopeId === e.id)?._sum.amount ?? 0) +
      (movedIn.find((s) => s.toEnvelopeId === e.id)?._sum.amount ?? 0) -
      (movedOut.find((s) => s.fromEnvelopeId === e.id)?._sum.amount ?? 0) -
      (spent.find((s) => s.envelopeId === e.id)?._sum.amount ?? 0),
  }));
}

/** Total expenses in the IST calendar month containing `today` ("YYYY-MM-DD"). */
export async function monthSpending(userId: string, today: string) {
  const start = day(`${IstDate.parse(today).slice(0, 7)}-01`);
  const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const r = await prisma.expense.aggregate({
    where: { userId, date: { gte: start, lt: next } },
    _sum: { amount: true },
  });
  return r._sum.amount ?? 0;
}

/** Expenses newest first, with the date as "YYYY-MM-DD". */
export async function listExpenses(userId: string) {
  const rows = await prisma.expense.findMany({
    where: { userId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 100,
  });
  return rows.map((r) => ({ ...r, date: r.date.toISOString().slice(0, 10) }));
}

/** Throws NOT_FOUND if the transfer isn't this user's. */
export async function deleteTransfer(userId: string, id: string) {
  const r = await prisma.transfer.deleteMany({ where: { id, userId } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** Transfers newest first, with the date as "YYYY-MM-DD". */
export async function listTransfers(userId: string) {
  const rows = await prisma.transfer.findMany({
    where: { userId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 100,
  });
  return rows.map((r) => ({ ...r, date: r.date.toISOString().slice(0, 10) }));
}
