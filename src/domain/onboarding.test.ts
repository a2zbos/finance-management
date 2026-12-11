import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "../../test/reset-db";
import { createAccount } from "./accounts";
import { recordIncome } from "./allocation";
import { createBill } from "./bills";
import { createEnvelope } from "./envelopes";
import { dismissOnboarding, onboardingProgress } from "./onboarding";
import { prisma } from "@/lib/db";
import { upsertUser } from "./users";

vi.setConfig({ testTimeout: 30_000 });

describe("first-run checklist", () => {
  let u: string;
  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
  });
  const done = async () => (await onboardingProgress(u)).steps.map((s) => s.done);

  it("a new user sees three open steps linking to their pages", async () => {
    const p = await onboardingProgress(u);
    expect(p.show).toBe(true);
    expect(p.steps.map((s) => s.href)).toEqual(["/accounts", "/allocate", "/bills"]);
    expect(await done()).toEqual([false, false, false]);
  });

  it("ticks each step from the user's data", async () => {
    const bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 0 })).id;
    expect(await done()).toEqual([true, false, false]);
    await recordIncome(u, { accountId: bank, amount: 100_000, date: "2026-12-01" });
    expect(await done()).toEqual([true, true, false]);
    const env = (await createEnvelope(u, "Subs")).id;
    await createBill(u, { name: "Netflix", amount: 64900, envelopeId: env, accountId: bank, frequency: "MONTHLY", startDate: "2026-12-05" }, "2026-12-01");
    expect(await done()).toEqual([true, true, true]);
  });

  it("hides once every step is done", async () => {
    const bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 0 })).id;
    await recordIncome(u, { accountId: bank, amount: 100_000, date: "2026-12-01" });
    const env = (await createEnvelope(u, "Subs")).id;
    await createBill(u, { name: "Netflix", amount: 64900, envelopeId: env, accountId: bank, frequency: "MONTHLY", startDate: "2026-12-05" }, "2026-12-01");
    expect((await onboardingProgress(u)).show).toBe(false);
  });

  it("hides after dismissal and stays hidden", async () => {
    await dismissOnboarding(u, new Date("2026-12-11T00:00:00Z"));
    expect((await onboardingProgress(u)).show).toBe(false);
  });

  it("is never shown to demo guests", async () => {
    await prisma.user.update({ where: { id: u }, data: { isGuest: true } });
    expect((await onboardingProgress(u)).show).toBe(false);
  });

  it("only counts the user's own data", async () => {
    const other = (await upsertUser({ email: "b@x.com" })).id;
    await createAccount(other, { name: "Bank", type: "BANK", openingBalance: 0 });
    expect(await done()).toEqual([false, false, false]);
  });
});
