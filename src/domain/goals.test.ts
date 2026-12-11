import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "../../test/reset-db";
import { createAccount } from "./accounts";
import { allocate, recordIncome } from "./allocation";
import { createEnvelope, deleteEnvelope } from "./envelopes";
import { clearGoal, listGoals, setGoal } from "./goals";
import { recordExpense } from "./spending";
import { upsertUser } from "./users";

vi.setConfig({ testTimeout: 30_000 });

describe("savings goals", () => {
  let u: string, trip: string, bank: string;
  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    trip = (await createEnvelope(u, "Trip")).id;
    bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 0 })).id;
  });
  const save = async (amount: number) => {
    await recordIncome(u, { accountId: bank, amount, date: "2026-12-01" });
    await allocate(u, { date: "2026-12-01", lines: [{ envelopeId: trip, amount }] });
  };
  const goal = async (today: string) => (await listGoals(u, today))[0];

  it("monthly amount = remaining ÷ months left, rounded up to the paisa", async () => {
    await setGoal(u, { envelopeId: trip, targetAmount: 1_000_000, targetDate: "2027-06-15" });
    await save(100_000);
    // Dec 2026 -> Jun 2027 = 6 months; remaining 9,00,000 paise / 6 = 1,50,000
    expect(await goal("2026-12-11")).toMatchObject({ name: "Trip", balance: 100_000, remaining: 900_000, monthsLeft: 6, monthlyNeeded: 150_000, status: "active" });
    await setGoal(u, { envelopeId: trip, targetAmount: 1_000_000, targetDate: "2027-03-01" });
    expect((await goal("2026-12-11")).monthlyNeeded).toBe(300_000); // 3 months
    await setGoal(u, { envelopeId: trip, targetAmount: 100_001 + 100_000, targetDate: "2027-03-01" });
    expect((await goal("2026-12-11")).monthlyNeeded).toBe(33_334); // 100001/3 rounded up
  });

  it("progress is balance ÷ target, capped at 100% and never below 0", async () => {
    await setGoal(u, { envelopeId: trip, targetAmount: 400_000, targetDate: "2027-06-15" });
    await save(100_000);
    expect((await goal("2026-12-11")).progress).toBe(0.25);
    await recordExpense(u, { accountId: bank, envelopeId: trip, amount: 300_000, date: "2026-12-02" });
    expect((await goal("2026-12-11")).progress).toBe(0); // balance negative
  });

  it("is reached when the balance is at or above the target; nothing more to save", async () => {
    await setGoal(u, { envelopeId: trip, targetAmount: 100_000, targetDate: "2027-06-15" });
    await save(100_000);
    expect(await goal("2026-12-11")).toMatchObject({ status: "reached", monthlyNeeded: 0, remaining: 0, progress: 1 });
    await save(50_000);
    expect(await goal("2026-12-11")).toMatchObject({ status: "reached", progress: 1 });
  });

  it("a goal due this month has 1 month left; a past-due goal is overdue and needs the whole remainder now", async () => {
    await setGoal(u, { envelopeId: trip, targetAmount: 500_000, targetDate: "2026-12-31" });
    expect(await goal("2026-12-11")).toMatchObject({ monthsLeft: 1, monthlyNeeded: 500_000, status: "active" });
    expect(await goal("2026-12-31")).toMatchObject({ monthsLeft: 1, status: "active" }); // due today
    expect(await goal("2027-01-01")).toMatchObject({ monthsLeft: 0, monthlyNeeded: 500_000, status: "overdue" });
    await save(500_000);
    expect(await goal("2027-01-01")).toMatchObject({ status: "reached" }); // reached beats overdue
  });

  it("setting a goal again replaces it; clearing removes it; deleting the envelope removes it", async () => {
    await setGoal(u, { envelopeId: trip, targetAmount: 100_000, targetDate: "2027-06-15" });
    await setGoal(u, { envelopeId: trip, targetAmount: 200_000, targetDate: "2027-07-15" });
    expect(await listGoals(u, "2026-12-11")).toMatchObject([{ target: 200_000, targetDate: "2027-07-15" }]);
    await clearGoal(u, trip);
    expect(await listGoals(u, "2026-12-11")).toHaveLength(0);
    await expect(clearGoal(u, trip)).rejects.toThrow("NOT_FOUND");
    await setGoal(u, { envelopeId: trip, targetAmount: 100_000, targetDate: "2027-06-15" });
    await deleteEnvelope(u, trip);
    expect(await listGoals(u, "2026-12-11")).toHaveLength(0);
  });

  it("rejects bad amounts and dates, and another user's envelope; goals are per-user", async () => {
    const ok = { envelopeId: trip, targetAmount: 100, targetDate: "2027-01-01" };
    await expect(setGoal(u, { ...ok, targetAmount: 0 })).rejects.toThrow();
    await expect(setGoal(u, { ...ok, targetDate: "soon" })).rejects.toThrow();
    const b = (await upsertUser({ email: "b@x.com" })).id;
    await expect(setGoal(b, ok)).rejects.toThrow("NOT_FOUND");
    await setGoal(u, ok);
    expect(await listGoals(b, "2026-12-11")).toHaveLength(0);
    await expect(clearGoal(b, trip)).rejects.toThrow("NOT_FOUND");
  });
});
