import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, istDate } from "@/lib/dates";
import { POLICY_VERSION } from "@/lib/policy";
import { createAccount } from "./accounts";
import { ensureStarterEnvelopes } from "./envelopes";
import { occurrenceDate } from "./schedule";
import { day } from "./shared";
import { recordConsent } from "./users";

export const MAX_GUESTS = 50;
export const GUEST_LIFETIME_MS = 24 * 60 * 60 * 1000;

const SALARY = 8_500_000; // paise, ₹85,000
const MONTHLY_SPLIT: Record<string, number> = {
  Rent: 2_500_000, EMI: 1_200_000, Groceries: 800_000, Utilities: 300_000, Transport: 300_000,
  "Eating Out": 400_000, Subscriptions: 150_000, Savings: 1_000_000, Fun: 200_000,
};
type Acct = "bank" | "cash" | "card";
// [day of month, envelope, paise, account, note]
const MONTHLY_SPENDING: [number, string, number, Acct, string][] = [
  [2, "Groceries", 185_000, "bank", "Weekly groceries"],
  [9, "Groceries", 162_000, "bank", "Weekly groceries"],
  [16, "Groceries", 171_000, "bank", "Weekly groceries"],
  [23, "Groceries", 158_000, "bank", "Weekly groceries"],
  [4, "Eating Out", 98_000, "card", "Dinner"],
  [13, "Eating Out", 64_500, "card", "Food delivery"],
  [21, "Eating Out", 142_000, "card", "Weekend lunch"],
  [27, "Eating Out", 115_000, "card", "Dinner with friends"],
  [6, "Transport", 120_000, "bank", "Fuel"],
  [19, "Transport", 90_000, "cash", "Auto and cab"],
  [11, "Fun", 150_000, "card", "Movie and snacks"],
  [25, "Fun", 200_000, "card", "Weekend trip"],
];
const CARD_BILL_PAYMENT = 300_000; // paid from the bank on the 28th

// Bills: each is paid for its 3 past occurrences; the next one is the unpaid one that becomes due.
const BILLS: { name: string; envelope: string; account: Acct; amount: number; paid: number[]; day?: number; dueInDays?: number; maxPayments?: number }[] = [
  { name: "Rent", envelope: "Rent", account: "bank", amount: 2_500_000, paid: [2_500_000, 2_500_000, 2_500_000], day: 5 },
  { name: "Home loan EMI", envelope: "EMI", account: "bank", amount: 1_200_000, paid: [1_200_000, 1_200_000, 1_200_000], day: 10, maxPayments: 24 },
  { name: "Netflix", envelope: "Subscriptions", account: "card", amount: 64_900, paid: [64_900, 64_900, 64_900], day: 15 },
  // always due within the reminder window, so the pop-up has something to show
  { name: "Electricity", envelope: "Utilities", account: "bank", amount: 240_000, paid: [231_000, 258_000, 219_000], dueInDays: 2 },
];

const pad = (n: number) => String(n).padStart(2, "0");

/** A calendar date n months from `date`, keeping the day where the month allows (else its last day). */
function shiftMonths(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = m - 1 + n;
  const year = y + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, lastDay))}`;
}

/** The first date on or after `today` that falls on `dayOfMonth` (1-28). */
function nextOnDay(today: string, dayOfMonth: number): string {
  const candidate = `${today.slice(0, 8)}${pad(dayOfMonth)}`;
  return candidate >= today ? candidate : shiftMonths(candidate, 1);
}

/**
 * Creates a private guest account (no allowlist, no password) with 3 months of sample data
 * relative to `now`. Throws DEMO_FULL when `maxGuests` guests already exist.
 */
export async function createDemoUser(now: Date, opts: { maxGuests?: number } = {}) {
  const maxGuests = opts.maxGuests ?? MAX_GUESTS;
  const today = istDate(now);
  await purgeExpiredDemoUsers(now); // free the slots of expired guests without waiting for the daily cron

  const guest = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7001)`; // so concurrent sign-ups can't pass the cap together
    if ((await tx.user.count({ where: { isGuest: true } })) >= maxGuests) throw new Error("DEMO_FULL");
    return tx.user.create({
      data: { email: `guest-${randomBytes(9).toString("hex")}@demo.invalid`, name: "Demo user", isGuest: true },
    });
  });

  try {
    await seed(guest.id, now, today);
  } catch (e) {
    await prisma.user.delete({ where: { id: guest.id } });
    throw e;
  }
  return guest;
}

async function seed(userId: string, now: Date, today: string) {
  // Guests see only fake data, so consent is recorded for them rather than asked.
  await recordConsent(userId, POLICY_VERSION, now);
  await ensureStarterEnvelopes(userId);
  const envelopes = new Map((await prisma.envelope.findMany({ where: { userId } })).map((e) => [e.name, e.id]));
  const accounts = {
    bank: (await createAccount(userId, { name: "HDFC Savings", type: "BANK", openingBalance: 5_000_000 })).id,
    cash: (await createAccount(userId, { name: "Wallet", type: "CASH", openingBalance: 500_000 })).id,
    card: (await createAccount(userId, { name: "ICICI Credit Card", type: "CARD", openingBalance: 0 })).id,
  };
  const env = (name: string) => envelopes.get(name)!;

  // Salary on the 1st of this and the previous two months, split across envelopes the same day.
  const months = [-2, -1, 0].map((n) => shiftMonths(`${today.slice(0, 8)}01`, n));
  await prisma.income.createMany({
    data: months.map((m) => ({ userId, accountId: accounts.bank, amount: SALARY, date: day(m), note: "Salary" })),
  });
  await prisma.allocation.createMany({
    data: months.flatMap((m) =>
      Object.entries(MONTHLY_SPLIT).map(([name, amount]) => ({ userId, envelopeId: env(name), amount, date: day(m) })),
    ),
  });

  const expenses: Prisma.ExpenseCreateManyInput[] = [];
  const transfers: Prisma.TransferCreateManyInput[] = [];
  for (const m of months) {
    for (const [d, envelope, amount, acct, note] of MONTHLY_SPENDING) {
      const date = `${m.slice(0, 8)}${pad(d)}`;
      if (date <= today) expenses.push({ userId, accountId: accounts[acct], envelopeId: env(envelope), amount, date: day(date), note });
    }
    const payDate = `${m.slice(0, 8)}28`;
    if (payDate <= today) {
      transfers.push({ userId, fromAccountId: accounts.bank, toAccountId: accounts.card, amount: CARD_BILL_PAYMENT, date: day(payDate), note: "Card bill" });
    }
  }

  for (const b of BILLS) {
    const next = b.day ? nextOnDay(today, b.day) : addDays(today, b.dueInDays!);
    const start = shiftMonths(next, -b.paid.length);
    const bill = await prisma.bill.create({
      data: {
        userId, name: b.name, amount: b.amount, envelopeId: env(b.envelope), accountId: accounts[b.account],
        frequency: "MONTHLY", startDate: day(start), activeFrom: day(start), maxPayments: b.maxPayments ?? null,
      },
    });
    b.paid.forEach((amount, k) =>
      expenses.push({
        userId, accountId: accounts[b.account], envelopeId: env(b.envelope), amount,
        date: day(occurrenceDate(start, "MONTHLY", k)), note: b.name, billId: bill.id, occurrence: k,
      }),
    );
  }
  await prisma.expense.createMany({ data: expenses });
  await prisma.transfer.createMany({ data: transfers });
}

/** Deletes guests created more than 24 hours before `now`, with all their data. Returns how many. */
export async function purgeExpiredDemoUsers(now: Date) {
  const r = await prisma.user.deleteMany({
    where: { isGuest: true, createdAt: { lt: new Date(now.getTime() - GUEST_LIFETIME_MS) } },
  });
  return r.count;
}
