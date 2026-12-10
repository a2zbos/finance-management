import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { upsertUser } from "./users";
import { createAccount, deleteAccount } from "./accounts";
import { createEnvelope, deleteEnvelope } from "./envelopes";
import {
  accountBalances, deleteExpense, deleteTransfer, editExpense, listTransfers, envelopeBalances, monthSpending, recordExpense, recordTransfer,
} from "./spending";

describe("expenses and transfers", () => {
  let u: string, bank: string, card: string, food: string, fun: string;
  const bal = async (id: string) => (await accountBalances(u)).find((x) => x.id === id)?.balance;
  const env = async (id: string) => (await envelopeBalances(u)).find((x) => x.id === id)?.balance;

  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 100000 })).id;
    card = (await createAccount(u, { name: "Card", type: "CARD", openingBalance: 0 })).id;
    food = (await createEnvelope(u, "Food")).id;
    fun = (await createEnvelope(u, "Fun")).id;
  });

  it("records, edits and deletes an expense, moving account and envelope balances", async () => {
    const e = await recordExpense(u, { accountId: bank, envelopeId: food, amount: 30000, date: "2026-12-05", note: "dal" });
    expect(await bal(bank)).toBe(70000);
    expect(await env(food)).toBe(-30000);
    await editExpense(u, e.id, { accountId: bank, envelopeId: fun, amount: 20000, date: "2026-12-06" });
    expect(await bal(bank)).toBe(80000);
    expect(await env(food)).toBe(0);
    expect(await env(fun)).toBe(-20000);
    await deleteExpense(u, e.id);
    expect(await bal(bank)).toBe(100000);
    expect(await env(fun)).toBe(0);
  });

  it("saves an expense even when the envelope is short (balance goes negative)", async () => {
    await recordExpense(u, { accountId: bank, envelopeId: food, amount: 5000, date: "2026-12-05" });
    expect(await env(food)).toBeLessThan(0);
  });

  it("rejects non-positive or fractional amounts and bad dates", async () => {
    const base = { accountId: bank, envelopeId: food, date: "2026-12-05" };
    await expect(recordExpense(u, { ...base, amount: 0 })).rejects.toThrow();
    await expect(recordExpense(u, { ...base, amount: -5 })).rejects.toThrow();
    await expect(recordExpense(u, { ...base, amount: 1.5 })).rejects.toThrow();
    await expect(recordExpense(u, { ...base, amount: 100, date: "5/12/2026" })).rejects.toThrow();
  });

  it("a transfer moves only account balances, not envelopes or spending", async () => {
    await recordTransfer(u, { fromAccountId: bank, toAccountId: card, amount: 40000, date: "2026-12-05" });
    expect(await bal(bank)).toBe(60000);
    expect(await bal(card)).toBe(40000);
    expect((await envelopeBalances(u)).every((e) => e.balance === 0)).toBe(true);
    expect(await monthSpending(u, "2026-12-10")).toBe(0);
  });

  it("rejects a transfer to the same account", async () => {
    await expect(recordTransfer(u, { fromAccountId: bank, toAccountId: bank, amount: 100, date: "2026-12-05" })).rejects.toThrow();
  });

  it("card purchase then paying the card bill counts as spending once", async () => {
    await recordExpense(u, { accountId: card, envelopeId: food, amount: 25000, date: "2026-12-03" });
    expect(await bal(card)).toBe(-25000); // owed
    expect(await env(food)).toBe(-25000); // came out of the envelope immediately
    await recordTransfer(u, { fromAccountId: bank, toAccountId: card, amount: 25000, date: "2026-12-08" });
    expect(await bal(card)).toBe(0);
    expect(await bal(bank)).toBe(75000);
    expect(await env(food)).toBe(-25000);
    expect(await monthSpending(u, "2026-12-10")).toBe(25000);
  });

  it("month spending counts the IST calendar month of today only", async () => {
    await recordExpense(u, { accountId: bank, envelopeId: food, amount: 100, date: "2026-11-30" });
    await recordExpense(u, { accountId: bank, envelopeId: food, amount: 200, date: "2026-12-01" });
    await recordExpense(u, { accountId: bank, envelopeId: food, amount: 400, date: "2026-12-31" });
    await recordExpense(u, { accountId: bank, envelopeId: food, amount: 800, date: "2027-01-01" });
    expect(await monthSpending(u, "2026-12-15")).toBe(600);
  });

  it("isolates users: B cannot touch A's records or use A's accounts and envelopes", async () => {
    const e = await recordExpense(u, { accountId: bank, envelopeId: food, amount: 100, date: "2026-12-05" });
    const b = (await upsertUser({ email: "b@x.com" })).id;
    const bBank = (await createAccount(b, { name: "B", type: "BANK", openingBalance: 0 })).id;
    const bEnv = (await createEnvelope(b, "Food")).id;
    const input = { accountId: bBank, envelopeId: bEnv, amount: 1, date: "2026-12-05" };
    await expect(editExpense(b, e.id, input)).rejects.toThrow("NOT_FOUND");
    await expect(deleteExpense(b, e.id)).rejects.toThrow("NOT_FOUND");
    await expect(recordExpense(b, { ...input, accountId: bank })).rejects.toThrow("NOT_FOUND");
    await expect(recordExpense(b, { ...input, envelopeId: food })).rejects.toThrow("NOT_FOUND");
    await expect(recordTransfer(b, { fromAccountId: bBank, toAccountId: card, amount: 1, date: "2026-12-05" })).rejects.toThrow("NOT_FOUND");
    expect(await accountBalances(b)).toEqual([{ id: bBank, balance: 0 }]);
    expect(await monthSpending(b, "2026-12-10")).toBe(0);
    expect(await monthSpending(u, "2026-12-10")).toBe(100);
  });

  it("refuses to delete an account or envelope that has transactions, until they are gone", async () => {
    const e = await recordExpense(u, { accountId: bank, envelopeId: food, amount: 100, date: "2026-12-05" });
    await expect(deleteAccount(u, bank)).rejects.toThrow("HAS_TRANSACTIONS");
    await expect(deleteEnvelope(u, food)).rejects.toThrow("HAS_TRANSACTIONS");
    await recordTransfer(u, { fromAccountId: card, toAccountId: bank, amount: 1, date: "2026-12-05" });
    await expect(deleteAccount(u, card)).rejects.toThrow("HAS_TRANSACTIONS");
    await deleteExpense(u, e.id);
    await expect(deleteEnvelope(u, food)).resolves.toBeUndefined();
  });

  it("lists and deletes a transfer, restoring both balances; B cannot delete A's", async () => {
    const t = await recordTransfer(u, { fromAccountId: bank, toAccountId: card, amount: 40000, date: "2026-12-05" });
    expect((await listTransfers(u)).map((x) => [x.id, x.date, x.amount])).toEqual([[t.id, "2026-12-05", 40000]]);
    const b = (await upsertUser({ email: "b@x.com" })).id;
    await expect(deleteTransfer(b, t.id)).rejects.toThrow("NOT_FOUND");
    expect(await listTransfers(b)).toEqual([]);
    await deleteTransfer(u, t.id);
    expect(await bal(bank)).toBe(100000);
    expect(await bal(card)).toBe(0);
    expect(await listTransfers(u)).toEqual([]);
  });
});
