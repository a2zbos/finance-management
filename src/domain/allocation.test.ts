import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { upsertUser } from "./users";
import { createAccount } from "./accounts";
import { createEnvelope } from "./envelopes";
import { accountBalances, envelopeBalances, monthSpending, recordExpense } from "./spending";
import { allocate, getTemplate, moveMoney, recordIncome, unassigned } from "./allocation";

describe("income, allocation and moving money", () => {
  let u: string, bank: string, rent: string, food: string;
  const bal = async (id: string) => (await accountBalances(u)).find((x) => x.id === id)?.balance;
  const env = async (id: string) => (await envelopeBalances(u)).find((x) => x.id === id)?.balance;

  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 0 })).id;
    rent = (await createEnvelope(u, "Rent")).id;
    food = (await createEnvelope(u, "Food")).id;
  });

  it("income raises the account balance and Unassigned", async () => {
    await recordIncome(u, { accountId: bank, amount: 100000, date: "2026-12-01" });
    expect(await bal(bank)).toBe(100000);
    expect(await unassigned(u)).toBe(100000);
  });

  it("allocate moves money from Unassigned into envelopes", async () => {
    await recordIncome(u, { accountId: bank, amount: 100000, date: "2026-12-01" });
    await allocate(u, { date: "2026-12-01", lines: [{ envelopeId: rent, amount: 60000 }, { envelopeId: food, amount: 15000 }] });
    expect(await unassigned(u)).toBe(25000);
    expect(await env(rent)).toBe(60000);
    expect(await env(food)).toBe(15000);
    expect(await bal(bank)).toBe(100000); // allocation doesn't move real money
  });

  it("rejects allocating more than Unassigned, saving nothing", async () => {
    await recordIncome(u, { accountId: bank, amount: 1000, date: "2026-12-01" });
    await expect(
      allocate(u, { date: "2026-12-01", lines: [{ envelopeId: rent, amount: 600 }, { envelopeId: food, amount: 500 }] }),
    ).rejects.toThrow("EXCEEDS_UNASSIGNED");
    expect(await unassigned(u)).toBe(1000);
    expect(await env(rent)).toBe(0);
  });

  it("rejects bad amounts and another user's envelope", async () => {
    await recordIncome(u, { accountId: bank, amount: 1000, date: "2026-12-01" });
    await expect(allocate(u, { date: "2026-12-01", lines: [{ envelopeId: rent, amount: 0 }] })).rejects.toThrow();
    const b = (await upsertUser({ email: "b@x.com" })).id;
    const bEnv = (await createEnvelope(b, "Rent")).id;
    await expect(allocate(u, { date: "2026-12-01", lines: [{ envelopeId: bEnv, amount: 100 }] })).rejects.toThrow("NOT_FOUND");
  });

  it("saves the split as a template and returns it for pre-filling; saving again replaces it", async () => {
    await recordIncome(u, { accountId: bank, amount: 100000, date: "2026-12-01" });
    expect(await getTemplate(u)).toEqual([]);
    await allocate(u, { date: "2026-12-01", saveAsTemplate: true, lines: [{ envelopeId: rent, amount: 60000 }, { envelopeId: food, amount: 15000 }] });
    expect((await getTemplate(u)).map((l) => [l.envelopeId, l.amount]).sort()).toEqual([[food, 15000], [rent, 60000]].sort());
    await allocate(u, { date: "2026-12-02", saveAsTemplate: true, lines: [{ envelopeId: rent, amount: 1000 }] });
    expect((await getTemplate(u)).map((l) => [l.envelopeId, l.amount])).toEqual([[rent, 1000]]);
  });

  it("envelope money rolls over across months", async () => {
    await recordIncome(u, { accountId: bank, amount: 100000, date: "2026-11-01" });
    await allocate(u, { date: "2026-11-30", lines: [{ envelopeId: food, amount: 50000 }] });
    await recordExpense(u, { accountId: bank, envelopeId: food, amount: 20000, date: "2026-12-02" });
    expect(await env(food)).toBe(30000);
    expect(await monthSpending(u, "2026-12-10")).toBe(20000);
  });

  it("moves money between envelopes and from Unassigned", async () => {
    await recordIncome(u, { accountId: bank, amount: 10000, date: "2026-12-01" });
    await moveMoney(u, { fromEnvelopeId: null, toEnvelopeId: food, amount: 4000, date: "2026-12-01" });
    expect(await unassigned(u)).toBe(6000);
    expect(await env(food)).toBe(4000);
    await moveMoney(u, { fromEnvelopeId: food, toEnvelopeId: rent, amount: 1500, date: "2026-12-02" });
    expect(await env(food)).toBe(2500);
    expect(await env(rent)).toBe(1500);
    expect(await unassigned(u)).toBe(6000);
  });

  it("covers a negative envelope from Unassigned; refuses more than Unassigned", async () => {
    await recordIncome(u, { accountId: bank, amount: 5000, date: "2026-12-01" });
    await recordExpense(u, { accountId: bank, envelopeId: food, amount: 3000, date: "2026-12-02" });
    expect(await env(food)).toBe(-3000);
    await moveMoney(u, { fromEnvelopeId: null, toEnvelopeId: food, amount: 3000, date: "2026-12-02" });
    expect(await env(food)).toBe(0);
    await expect(moveMoney(u, { fromEnvelopeId: null, toEnvelopeId: food, amount: 5000, date: "2026-12-02" })).rejects.toThrow("EXCEEDS_UNASSIGNED");
    await expect(moveMoney(u, { fromEnvelopeId: food, toEnvelopeId: food, amount: 1, date: "2026-12-02" })).rejects.toThrow();
  });

  it("isolates users: B has no Unassigned or template from A, and cannot use A's ids", async () => {
    await recordIncome(u, { accountId: bank, amount: 10000, date: "2026-12-01" });
    await allocate(u, { date: "2026-12-01", saveAsTemplate: true, lines: [{ envelopeId: rent, amount: 100 }] });
    const b = (await upsertUser({ email: "b@x.com" })).id;
    const bEnv = (await createEnvelope(b, "Rent")).id;
    expect(await unassigned(b)).toBe(0);
    expect(await getTemplate(b)).toEqual([]);
    await expect(recordIncome(b, { accountId: bank, amount: 1, date: "2026-12-01" })).rejects.toThrow("NOT_FOUND");
    await expect(moveMoney(b, { fromEnvelopeId: rent, toEnvelopeId: bEnv, amount: 1, date: "2026-12-01" })).rejects.toThrow("NOT_FOUND");
  });

  it("two simultaneous allocations can't together exceed Unassigned", async () => {
    await recordIncome(u, { accountId: bank, amount: 1000, date: "2026-12-01" });
    const one = () => allocate(u, { date: "2026-12-01", lines: [{ envelopeId: rent, amount: 600 }] });
    const results = await Promise.allSettled([one(), one()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await unassigned(u)).toBe(400);
  });
});
