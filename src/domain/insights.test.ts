import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "../../test/reset-db";
import { createAccount } from "./accounts";
import { allocate, moveMoney, recordIncome } from "./allocation";
import { createEnvelope } from "./envelopes";
import { monthlyInsights } from "./insights";
import { recordExpense, recordTransfer } from "./spending";
import { upsertUser } from "./users";

vi.setConfig({ testTimeout: 30_000 });

describe("monthly insights", () => {
  let u: string, bank: string, card: string, food: string, fun: string, rent: string;
  const spend = (envelopeId: string, amount: number, date: string, note?: string) =>
    recordExpense(u, { accountId: bank, envelopeId, amount, date, note });

  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 0 })).id;
    card = (await createAccount(u, { name: "Card", type: "CARD", openingBalance: 0 })).id;
    food = (await createEnvelope(u, "Food")).id;
    fun = (await createEnvelope(u, "Fun")).id;
    rent = (await createEnvelope(u, "Rent")).id;
  });

  it("compares each envelope's spending with the previous month, in amount and percent", async () => {
    await spend(food, 10_000, "2026-11-10");
    await spend(food, 15_000, "2026-12-01");
    await spend(food, 5_000, "2026-12-31"); // last day still December
    await spend(fun, 4_000, "2026-12-15"); // nothing in November
    await spend(rent, 20_000, "2026-11-30"); // nothing in December
    await spend(food, 99_000, "2027-01-01"); // next month: ignored
    const r = await monthlyInsights(u, "2026-12");
    expect(r.month).toBe("2026-12");
    expect(r.previousMonth).toBe("2026-11");
    expect(r.perEnvelope).toEqual([
      { envelopeId: food, name: "Food", spent: 20_000, previous: 10_000, change: 10_000, changePct: 1 },
      { envelopeId: fun, name: "Fun", spent: 4_000, previous: 0, change: 4_000, changePct: null }, // no % from zero
      { envelopeId: rent, name: "Rent", spent: 0, previous: 20_000, change: -20_000, changePct: -1 },
    ]);
  });

  it("previous month of January is December of the year before", async () => {
    await spend(food, 7_000, "2026-12-20");
    const r = await monthlyInsights(u, "2027-01");
    expect(r.previousMonth).toBe("2026-12");
    expect(r.perEnvelope[0]).toMatchObject({ spent: 0, previous: 7_000 });
  });

  it("lists the 5 biggest expenses of the month, largest first", async () => {
    for (const [i, a] of [100, 600, 300, 700, 200, 500, 400].entries()) await spend(food, a, `2026-12-0${i + 1}`, `n${a}`);
    await spend(food, 9_999, "2026-11-30"); // other month
    const r = await monthlyInsights(u, "2026-12");
    expect(r.topExpenses.map((e) => e.amount)).toEqual([700, 600, 500, 400, 300]);
    expect(r.topExpenses[0]).toMatchObject({ note: "n700", envelopeName: "Food", date: "2026-12-04" });
  });

  it("lists envelopes with a negative balance at the end of that month, using all-time money up to then", async () => {
    await recordIncome(u, { accountId: bank, amount: 100_000, date: "2026-11-01" });
    await allocate(u, { date: "2026-11-01", lines: [{ envelopeId: food, amount: 30_000 }, { envelopeId: fun, amount: 10_000 }] });
    await spend(food, 40_000, "2026-12-10"); // food: 30,000 - 40,000 = -10,000 at end of Dec
    await spend(fun, 5_000, "2026-12-10"); // fun: +5,000, fine
    await spend(rent, 1_000, "2027-01-05"); // after the month: doesn't count for Dec
    await moveMoney(u, { fromEnvelopeId: null, toEnvelopeId: food, amount: 10_000, date: "2027-01-02" }); // after: doesn't rescue Dec
    expect((await monthlyInsights(u, "2026-12")).overBudget).toEqual([{ envelopeId: food, name: "Food", balance: -10_000 }]);
    expect((await monthlyInsights(u, "2026-11")).overBudget).toEqual([]);
    expect((await monthlyInsights(u, "2027-01")).overBudget).toEqual([{ envelopeId: rent, name: "Rent", balance: -1_000 }]);
  });

  it("savings rate = (income − expenses) ÷ income; transfers are neither; null when there is no income", async () => {
    expect((await monthlyInsights(u, "2026-12")).savingsRate).toBeNull();
    await recordIncome(u, { accountId: bank, amount: 100_000, date: "2026-12-01" });
    await recordIncome(u, { accountId: bank, amount: 50_000, date: "2026-11-30" }); // other month
    await spend(food, 60_000, "2026-12-05");
    await recordTransfer(u, { fromAccountId: bank, toAccountId: card, amount: 25_000, date: "2026-12-06" });
    expect(await monthlyInsights(u, "2026-12")).toMatchObject({ income: 100_000, expenses: 60_000, savingsRate: 0.4 });
    await spend(food, 90_000, "2026-12-07");
    expect((await monthlyInsights(u, "2026-12")).savingsRate).toBeCloseTo(-0.5); // overspent
  });

  it("rejects a malformed month and sees only the user's own data", async () => {
    await expect(monthlyInsights(u, "2026-13")).rejects.toThrow();
    await expect(monthlyInsights(u, "Dec 2026")).rejects.toThrow();
    await spend(food, 5_000, "2026-12-05");
    const other = (await upsertUser({ email: "b@x.com" })).id;
    expect(await monthlyInsights(other, "2026-12")).toMatchObject({ perEnvelope: [], topExpenses: [], overBudget: [], income: 0, expenses: 0 });
  });
});
