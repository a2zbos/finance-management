import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { upsertUser } from "./users";
import { createAccount, deleteAccount } from "./accounts";
import { createEnvelope } from "./envelopes";
import { accountBalances, envelopeBalances, listExpenses } from "./spending";
import { createBill, deleteBill, markBillPaid, setBillPaused, updateBill, upcomingBills } from "./bills";

describe("recurring bills", () => {
  let u: string, bank: string, rent: string;
  const base = () => ({
    name: "Rent", amount: 2000000, envelopeId: rent, accountId: bank, frequency: "MONTHLY" as const, startDate: "2027-01-31",
  });
  const next = async () => (await upcomingBills(u))[0];

  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 5000000 })).id;
    rent = (await createEnvelope(u, "Rent")).id;
  });

  it("shows the next unpaid occurrence; paying advances to the next, 31st falling on month end", async () => {
    await createBill(u, base(), "2027-01-10");
    expect(await next()).toMatchObject({ name: "Rent", occurrence: 0, date: "2027-01-31", amount: 2000000 });
    const b = (await next()).billId;
    await markBillPaid(u, { billId: b, occurrence: 0, paidOn: "2027-01-29" });
    expect(await next()).toMatchObject({ occurrence: 1, date: "2027-02-28" });
  });

  it("mark paid records an expense on the bill's envelope and account, with the actual amount if given", async () => {
    await createBill(u, base(), "2027-01-10");
    const b = (await next()).billId;
    await markBillPaid(u, { billId: b, occurrence: 0, paidOn: "2027-01-29", amount: 1850000 });
    expect((await listExpenses(u)).map((e) => [e.amount, e.date, e.billId, e.occurrence])).toEqual([[1850000, "2027-01-29", b, 0]]);
    expect((await accountBalances(u))[0].balance).toBe(5000000 - 1850000);
    expect((await envelopeBalances(u))[0].balance).toBe(-1850000);
  });

  it("defaults the paid amount to the estimate and can't pay the same occurrence twice", async () => {
    await createBill(u, base(), "2027-01-10");
    const b = (await next()).billId;
    await markBillPaid(u, { billId: b, occurrence: 0, paidOn: "2027-01-29" });
    expect((await listExpenses(u))[0].amount).toBe(2000000);
    await expect(markBillPaid(u, { billId: b, occurrence: 0, paidOn: "2027-01-30" })).rejects.toThrow("ALREADY_PAID");
    expect(await listExpenses(u)).toHaveLength(1);
  });

  it("an overdue occurrence stays first until paid", async () => {
    await createBill(u, { ...base(), startDate: "2027-01-05" }, "2027-01-01");
    expect(await next()).toMatchObject({ occurrence: 0, date: "2027-01-05" });
  });

  it("a bill added after its first date starts from today's cycle", async () => {
    await createBill(u, { ...base(), startDate: "2027-01-05" }, "2027-03-20");
    expect(await next()).toMatchObject({ occurrence: 3, date: "2027-04-05" });
  });

  it("stops after N payments", async () => {
    await createBill(u, { ...base(), maxPayments: 2 }, "2027-01-10");
    const b = (await next()).billId;
    await markBillPaid(u, { billId: b, occurrence: 0, paidOn: "2027-01-31" });
    await markBillPaid(u, { billId: b, occurrence: 1, paidOn: "2027-02-28" });
    expect(await upcomingBills(u)).toEqual([]);
    await expect(markBillPaid(u, { billId: b, occurrence: 2, paidOn: "2027-03-31" })).rejects.toThrow("INVALID_OCCURRENCE");
  });

  it("stops after the end date", async () => {
    await createBill(u, { ...base(), startDate: "2027-01-15", endDate: "2027-02-20" }, "2027-01-10");
    const b = (await next()).billId;
    await markBillPaid(u, { billId: b, occurrence: 0, paidOn: "2027-01-15" });
    expect(await next()).toMatchObject({ date: "2027-02-15" });
    await markBillPaid(u, { billId: b, occurrence: 1, paidOn: "2027-02-15" });
    expect(await upcomingBills(u)).toEqual([]); // 15 Mar is after the end date
  });

  it("paused bills produce nothing; resuming skips what was missed while paused", async () => {
    const bill = await createBill(u, base(), "2027-01-10");
    await setBillPaused(u, bill.id, true, "2027-01-20");
    expect(await upcomingBills(u)).toEqual([]);
    await setBillPaused(u, bill.id, false, "2027-03-10");
    expect(await next()).toMatchObject({ date: "2027-03-31" });
  });

  it("edits a bill and deleting it keeps the expenses it produced", async () => {
    const bill = await createBill(u, base(), "2027-01-10");
    await updateBill(u, bill.id, { ...base(), name: "Flat rent", amount: 2100000 });
    expect(await next()).toMatchObject({ name: "Flat rent", amount: 2100000 });
    await markBillPaid(u, { billId: bill.id, occurrence: 0, paidOn: "2027-01-31" });
    await deleteBill(u, bill.id);
    expect(await upcomingBills(u)).toEqual([]);
    expect(await listExpenses(u)).toHaveLength(1);
  });

  it("locks the schedule once a payment exists, but still allows other edits", async () => {
    const bill = await createBill(u, base(), "2027-01-10");
    await markBillPaid(u, { billId: bill.id, occurrence: 0, paidOn: "2027-01-31" });
    await expect(updateBill(u, bill.id, { ...base(), frequency: "WEEKLY" })).rejects.toThrow("SCHEDULE_LOCKED");
    await expect(updateBill(u, bill.id, { ...base(), startDate: "2027-01-15" })).rejects.toThrow("SCHEDULE_LOCKED");
    await expect(updateBill(u, bill.id, { ...base(), amount: 2200000 })).resolves.toBeUndefined();
  });

  it("an account used by a bill can't be deleted", async () => {
    await createBill(u, base(), "2027-01-10");
    await expect(deleteAccount(u, bank)).rejects.toThrow("HAS_TRANSACTIONS");
  });

  it("validates input", async () => {
    await expect(createBill(u, { ...base(), startDate: "2027-02-30" }, "2027-01-10")).rejects.toThrow();
    await expect(createBill(u, { ...base(), amount: 0 }, "2027-01-10")).rejects.toThrow();
    await expect(createBill(u, { ...base(), remindDaysBefore: -1 }, "2027-01-10")).rejects.toThrow();
    await expect(createBill(u, { ...base(), maxPayments: 0 }, "2027-01-10")).rejects.toThrow();
    await expect(createBill(u, { ...base(), endDate: "2027-01-01" }, "2027-01-10")).rejects.toThrow();
  });

  it("isolates users: B cannot see, edit, pay, pause or delete A's bill, or use A's ids", async () => {
    const bill = await createBill(u, base(), "2027-01-10");
    const b = (await upsertUser({ email: "b@x.com" })).id;
    const bBank = (await createAccount(b, { name: "B", type: "BANK", openingBalance: 0 })).id;
    const bEnv = (await createEnvelope(b, "Rent")).id;
    const mine = { ...base(), accountId: bBank, envelopeId: bEnv };
    expect(await upcomingBills(b)).toEqual([]);
    await expect(updateBill(b, bill.id, mine)).rejects.toThrow("NOT_FOUND");
    await expect(markBillPaid(b, { billId: bill.id, occurrence: 0, paidOn: "2027-01-31" })).rejects.toThrow("NOT_FOUND");
    await expect(setBillPaused(b, bill.id, true, "2027-01-10")).rejects.toThrow("NOT_FOUND");
    await expect(deleteBill(b, bill.id)).rejects.toThrow("NOT_FOUND");
    await expect(createBill(b, base(), "2027-01-10")).rejects.toThrow("NOT_FOUND"); // A's account/envelope ids
    expect(await upcomingBills(u)).toHaveLength(1);
  });
});
