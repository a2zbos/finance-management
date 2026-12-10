import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { upsertUser } from "./users";
import { createAccount } from "./accounts";
import { createEnvelope } from "./envelopes";
import { createBill, markBillPaid, setBillPaused } from "./bills";
import { dueBills, reminderPopup, snoozeBill } from "./reminders";

describe("reminders", () => {
  let u: string, bank: string, rent: string;
  // A monthly bill due on `due`; reminds 3 days before unless told otherwise.
  const bill = (due: string, extra: Record<string, unknown> = {}) =>
    createBill(u, { name: "Rent", amount: 100000, envelopeId: rent, accountId: bank, frequency: "MONTHLY", startDate: due, ...extra }, due);
  const names = async (today: string) => (await dueBills(u, today)).map((b) => b.name);

  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 0 })).id;
    rent = (await createEnvelope(u, "Rent")).id;
  });

  it("is due from its reminder window until 3 days overdue, and not outside", async () => {
    await bill("2027-03-10");
    expect(await names("2027-03-06")).toEqual([]); // 4 days ahead, window is 3
    expect(await names("2027-03-07")).toEqual(["Rent"]); // 3 days ahead
    expect(await names("2027-03-10")).toEqual(["Rent"]); // due today
    expect(await names("2027-03-13")).toEqual(["Rent"]); // 3 days overdue
    expect(await names("2027-03-14")).toEqual([]); // reminders stop
  });

  it("uses the bill's own reminder window", async () => {
    await bill("2027-03-10", { remindDaysBefore: 0 });
    expect(await names("2027-03-09")).toEqual([]);
    expect(await names("2027-03-10")).toEqual(["Rent"]);
  });

  it("reports how many days until due (negative when overdue)", async () => {
    await bill("2027-03-10");
    expect((await dueBills(u, "2027-03-08"))[0].daysUntilDue).toBe(2);
    expect((await dueBills(u, "2027-03-12"))[0].daysUntilDue).toBe(-2);
  });

  it("drops a bill once paid, and ignores paused bills", async () => {
    const b = await bill("2027-03-10");
    await setBillPaused(u, b.id, true, "2027-03-01");
    expect(await names("2027-03-10")).toEqual([]);
    await setBillPaused(u, b.id, false, "2027-03-01");
    await markBillPaid(u, { billId: b.id, occurrence: 0, paidOn: "2027-03-10" });
    expect(await names("2027-03-10")).toEqual([]); // next one is 10 Apr
  });

  it("snooze hides a bill until the next day", async () => {
    const b = await bill("2027-03-10");
    await snoozeBill(u, b.id, "2027-03-10");
    expect(await names("2027-03-10")).toEqual([]);
    expect(await names("2027-03-11")).toEqual(["Rent"]);
  });

  it("the pop-up shows at most once per IST day, and again the next day", async () => {
    await bill("2027-03-10");
    expect((await reminderPopup(u, "2027-03-10")).map((b) => b.name)).toEqual(["Rent"]);
    expect(await reminderPopup(u, "2027-03-10")).toEqual([]);
    expect((await dueBills(u, "2027-03-10")).length).toBe(1); // the bell still counts it
    expect((await reminderPopup(u, "2027-03-11")).map((b) => b.name)).toEqual(["Rent"]);
  });

  it("an empty pop-up doesn't use up the day", async () => {
    expect(await reminderPopup(u, "2027-03-10")).toEqual([]);
    await bill("2027-03-10");
    expect((await reminderPopup(u, "2027-03-10")).map((b) => b.name)).toHaveLength(1);
  });

  it("isolates users: B sees none of A's bills, can't snooze them, and has their own pop-up day", async () => {
    const b1 = await bill("2027-03-10");
    const b = (await upsertUser({ email: "b@x.com" })).id;
    expect(await dueBills(b, "2027-03-10")).toEqual([]);
    await expect(snoozeBill(b, b1.id, "2027-03-10")).rejects.toThrow("NOT_FOUND");
    await reminderPopup(u, "2027-03-10");
    expect(await names("2027-03-10")).toEqual(["Rent"]); // A's bill not snoozed by B's attempt
    await createBill(b, { name: "Wifi", amount: 50000, envelopeId: (await createEnvelope(b, "Net")).id, accountId: (await createAccount(b, { name: "B", type: "BANK", openingBalance: 0 })).id, frequency: "MONTHLY", startDate: "2027-03-10" }, "2027-03-10");
    expect((await reminderPopup(b, "2027-03-10")).map((x) => x.name)).toEqual(["Wifi"]); // A already used theirs
  });
});
