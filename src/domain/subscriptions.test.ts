import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "../../test/reset-db";
import { createAccount } from "./accounts";
import { createBill, listBills, markBillPaid, type BillInputType } from "./bills";
import { createEnvelope } from "./envelopes";
import { listSubscriptions, reviewSubscription, setSubscriptionFlag } from "./subscriptions";
import { upsertUser } from "./users";

vi.setConfig({ testTimeout: 30_000 });

describe("subscription audit", () => {
  let u: string, subs: string, fun: string, bank: string;
  const bill = (over: Partial<BillInputType> = {}, today = "2026-12-01") =>
    createBill(u, { name: "Netflix", amount: 64900, envelopeId: subs, accountId: bank, frequency: "MONTHLY", startDate: "2026-12-05", ...over }, today);
  const one = async (today: string) => (await listSubscriptions(u, today)).items[0];

  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    subs = (await createEnvelope(u, "Subscriptions")).id;
    fun = (await createEnvelope(u, "Fun")).id;
    bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 0 })).id;
  });

  it("lists bills in the Subscriptions envelope or flagged as subscriptions, and no others", async () => {
    await bill();
    const gym = await bill({ name: "Gym", envelopeId: fun });
    await bill({ name: "Rent", envelopeId: fun });
    expect((await listSubscriptions(u, "2026-12-01")).items.map((i) => i.name)).toEqual(["Netflix"]);
    await setSubscriptionFlag(u, gym.id, true);
    expect((await listSubscriptions(u, "2026-12-01")).items.map((i) => i.name).sort()).toEqual(["Gym", "Netflix"]);
    await setSubscriptionFlag(u, gym.id, false);
    expect((await listSubscriptions(u, "2026-12-01")).items).toHaveLength(1);
  });

  it("normalises cost to monthly and yearly from any frequency, and totals them", async () => {
    await bill({ name: "W", amount: 1000, frequency: "WEEKLY" }); // 52 x
    await bill({ name: "M", amount: 1000, frequency: "MONTHLY" }); // 12 x
    await bill({ name: "Q", amount: 1000, frequency: "QUARTERLY" }); // 4 x
    await bill({ name: "Y", amount: 1000, frequency: "YEARLY" });
    const { items, yearlyTotal, monthlyTotal } = await listSubscriptions(u, "2026-12-01");
    expect(Object.fromEntries(items.map((i) => [i.name, i.yearlyCost]))).toEqual({ W: 52000, M: 12000, Q: 4000, Y: 1000 });
    expect(items.find((i) => i.name === "Y")!.monthlyCost).toBe(83); // 1000/12 rounded
    expect(yearlyTotal).toBe(69000);
    expect(monthlyTotal).toBe(Math.round(69000 / 12));
  });

  it("a review is due once 90 days have passed since the last review (or since the bill started tracking)", async () => {
    const b = await bill({}, "2026-12-01");
    expect((await one("2027-02-28")).reviewDue).toBe(false); // 89 days after 2026-12-01
    expect((await one("2027-03-01")).reviewDue).toBe(true); // 90 days
    await reviewSubscription(u, b.id, "keep", "2027-03-01");
    expect(await one("2027-03-01")).toMatchObject({ reviewDue: false, lastReviewedOn: "2027-03-01" });
    expect((await one("2027-05-29")).reviewDue).toBe(false); // 89 days
    expect((await one("2027-05-30")).reviewDue).toBe(true); // 90 days
  });

  it("Cancel pauses the bill, stamps the review, drops it from totals and never asks again", async () => {
    const b = await bill();
    await reviewSubscription(u, b.id, "cancel", "2027-03-01");
    expect((await listBills(u))[0].paused).toBe(true);
    const r = await listSubscriptions(u, "2028-01-01");
    expect(r.items[0]).toMatchObject({ paused: true, reviewDue: false });
    expect(r.yearlyTotal).toBe(0);
  });

  it("flags a price change when the latest payment differs from the one before, and not otherwise", async () => {
    const b = await bill();
    const pay = (occurrence: number, amount: number) => markBillPaid(u, { billId: b.id, occurrence, paidOn: "2026-12-05", amount });
    expect((await one("2026-12-06")).priceChange).toBeNull(); // no payments
    await pay(0, 64900);
    expect((await one("2026-12-06")).priceChange).toBeNull(); // one payment
    await pay(1, 64900);
    expect((await one("2026-12-06")).priceChange).toBeNull(); // same
    await pay(2, 79900);
    expect((await one("2026-12-06")).priceChange).toEqual({ from: 64900, to: 79900 });
    expect((await one("2026-12-06")).yearlyCost).toBe(79900 * 12); // cost follows what you now pay
    await pay(3, 79900);
    expect((await one("2026-12-06")).priceChange).toBeNull(); // settled at the new price
  });

  it("is per-user: another user can't review or flag my bills or see them", async () => {
    const b = await bill();
    const other = (await upsertUser({ email: "b@x.com" })).id;
    expect((await listSubscriptions(other, "2026-12-01")).items).toHaveLength(0);
    await expect(reviewSubscription(other, b.id, "keep", "2026-12-01")).rejects.toThrow("NOT_FOUND");
    await expect(setSubscriptionFlag(other, b.id, true)).rejects.toThrow("NOT_FOUND");
  });
});
