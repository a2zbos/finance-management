import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb } from "../../test/reset-db";
import { createAccount, listAccounts } from "./accounts";
import { dueBills, reminderPopup } from "./reminders";
import { unassigned } from "./allocation";
import { listEnvelopes } from "./envelopes";
import { accountBalances, envelopeBalances, listExpenses, monthSpending } from "./spending";
import { upcomingBills } from "./bills";
import { hasConsent, getUserStatus, registerUser, upsertUser, verifyPassword } from "./users";
import { createDemoUser, purgeExpiredDemoUsers } from "./demo";
import { POLICY_VERSION } from "@/lib/policy";

const NOW = new Date("2027-03-12T06:00:00Z"); // 11:30 IST, 12 Mar 2027
const TODAY = "2027-03-12";

// createdAt comes from the DB clock; pin it to NOW so the lazy purge in createDemoUser doesn't see these as expired.
async function guest(opts?: { maxGuests?: number }) {
  const g = await createDemoUser(NOW, opts);
  await prisma.user.update({ where: { id: g.id }, data: { createdAt: NOW } });
  return g;
}

describe("demo mode", () => {
  beforeEach(resetDb);

  it("creates a private guest with 3 months of realistic data, ready to use", async () => {
    const g = await guest();
    expect(g.isGuest).toBe(true);
    expect(g.passwordHash).toBeNull();
    expect(await hasConsent(g.id, POLICY_VERSION)).toBe(true);

    expect((await listAccounts(g.id)).map((a) => a.type).sort()).toEqual(["BANK", "CARD", "CASH"]);
    expect(await listEnvelopes(g.id)).toHaveLength(9);
    expect(await unassigned(g.id)).toBeGreaterThan(0);

    const expenses = await listExpenses(g.id);
    expect(expenses.every((e) => e.date <= TODAY)).toBe(true); // nothing in the future
    const months = new Set(expenses.map((e) => e.date.slice(0, 7)));
    for (const m of ["2027-01", "2027-02", "2027-03"]) expect(months).toContain(m);
    expect(await monthSpending(g.id, TODAY)).toBeGreaterThan(0);

    const names = (await upcomingBills(g.id)).map((b) => b.name).sort();
    expect(names).toEqual(["Electricity", "Home loan EMI", "Netflix", "Rent"]);
    // history is paid up; something is due so the reminder pop-up has content
    expect((await dueBills(g.id, TODAY)).length).toBeGreaterThan(0);
    expect((await reminderPopup(g.id, TODAY)).length).toBeGreaterThan(0);
    // a few envelopes overspent, shown negative
    expect((await envelopeBalances(g.id)).some((e) => e.balance < 0)).toBe(true);
    expect((await accountBalances(g.id)).length).toBe(3);
  }, 20_000);

  it("works on any date, including month ends and the 31st", async () => {
    for (const d of ["2027-01-31T06:00:00Z", "2027-03-01T06:00:00Z", "2028-02-29T06:00:00Z"]) {
      await resetDb();
      const g = await createDemoUser(new Date(d));
      const today = d.slice(0, 10);
      expect((await listExpenses(g.id)).every((e) => e.date <= today)).toBe(true);
      expect((await dueBills(g.id, today)).length).toBeGreaterThan(0);
    }
  }, 60_000);

  it("gives each guest their own private copy", async () => {
    const a = await guest();
    const b = await guest();
    expect(a.email).not.toBe(b.email);
    const idsA = (await listAccounts(a.id)).map((x) => x.id);
    const idsB = (await listAccounts(b.id)).map((x) => x.id);
    expect(idsA.filter((id) => idsB.includes(id))).toEqual([]);
    await createAccount(a.id, { name: "Extra", type: "CASH", openingBalance: 0 });
    expect(await listAccounts(b.id)).toHaveLength(3);
  }, 20_000);

  it("refuses with DEMO_FULL once the cap of guests exists", async () => {
    await guest({ maxGuests: 2 });
    await guest({ maxGuests: 2 });
    await expect(guest({ maxGuests: 2 })).rejects.toThrow("DEMO_FULL");
    expect(await prisma.user.count({ where: { isGuest: true } })).toBe(2);
  }, 20_000);

  it("real users don't count towards the cap", async () => {
    await upsertUser({ email: "real@x.com" });
    await guest({ maxGuests: 1 });
    await expect(guest({ maxGuests: 1 })).rejects.toThrow("DEMO_FULL");
  }, 20_000);

  it("sign-up clears expired guests first, so they don't hold the cap", async () => {
    const old = await guest({ maxGuests: 1 });
    await prisma.user.update({ where: { id: old.id }, data: { createdAt: new Date("2027-03-01T00:00:00Z") } });
    const fresh = await createDemoUser(NOW, { maxGuests: 1 });
    expect(fresh.id).not.toBe(old.id);
    expect(await prisma.user.findUnique({ where: { id: old.id } })).toBeNull();
  }, 20_000);

  it("purges only guests older than 24 hours, with all their data", async () => {
    const old = await guest();
    const fresh = await guest();
    const real = await upsertUser({ email: "real@x.com" });
    await createAccount(real.id, { name: "Mine", type: "BANK", openingBalance: 100 });
    await prisma.user.update({ where: { id: old.id }, data: { createdAt: new Date("2027-03-11T05:59:00Z") } });
    await prisma.user.update({ where: { id: fresh.id }, data: { createdAt: new Date("2027-03-11T06:01:00Z") } });
    await prisma.user.update({ where: { id: real.id }, data: { createdAt: new Date("2020-01-01T00:00:00Z") } });

    expect(await purgeExpiredDemoUsers(NOW)).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await prisma.expense.count({ where: { userId: old.id } })).toBe(0);
    expect(await prisma.bill.count({ where: { userId: old.id } })).toBe(0);
    expect(await listAccounts(fresh.id)).toHaveLength(3);
    expect(await listAccounts(real.id)).toHaveLength(1); // never a real user, however old
    expect(await purgeExpiredDemoUsers(NOW)).toBe(0);
  }, 20_000);

  it("a guest can never become a real account", async () => {
    const g = await guest();
    await expect(
      registerUser({ email: g.email, password: "correct horse", allowlist: g.email }),
    ).rejects.toThrow("EMAIL_TAKEN");
    expect(await verifyPassword(g.email, "anything")).toBeNull();
    expect((await prisma.user.findUnique({ where: { id: g.id } }))?.passwordHash).toBeNull();
  }, 20_000);

  it("getUserStatus tells guests from members and knows about deleted users", async () => {
    const g = await guest();
    const m = await upsertUser({ email: "real@x.com" });
    expect(await getUserStatus(g.id)).toMatchObject({ isGuest: true });
    expect(await getUserStatus(m.id)).toMatchObject({ isGuest: false });
    await purgeExpiredDemoUsers(new Date("2027-03-14T00:00:00Z"));
    expect(await getUserStatus(g.id)).toBeNull();
  }, 20_000);
});
