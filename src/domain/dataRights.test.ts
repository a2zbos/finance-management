import { readFileSync } from "node:fs";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb } from "../../test/reset-db";
import { createAccount } from "./accounts";
import { allocate, moveMoney, recordIncome } from "./allocation";
import { createBill, markBillPaid } from "./bills";
import { deleteAccount, exportData } from "./dataRights";
import { ensureStarterEnvelopes, listEnvelopes } from "./envelopes";
import { commitImport, previewImport, saveMapping } from "./csvImport";
import { setGoal } from "./goals";
import { createRule } from "./rules";
import { recordExpense, recordTransfer } from "./spending";
import { recordConsent, upsertUser } from "./users";

vi.setConfig({ testTimeout: 30_000 }); // populating users round-trips to the remote test DB

/** A user with at least one row in every table that holds user data. */
async function populatedUser(email: string) {
  const u = await upsertUser({ email, name: "Joel" });
  await recordConsent(u.id, "2026-12-01", new Date("2026-12-01T10:00:00Z"));
  await ensureStarterEnvelopes(u.id);
  const [rent, food] = (await listEnvelopes(u.id)).slice(0, 2);
  const bank = await createAccount(u.id, { name: "HDFC", type: "BANK", openingBalance: 0 });
  const card = await createAccount(u.id, { name: "Card", type: "CARD", openingBalance: 0 });
  await recordIncome(u.id, { accountId: bank.id, amount: 5_000_000, date: "2026-12-01", note: "Salary" });
  await allocate(u.id, { date: "2026-12-01", lines: [{ envelopeId: rent.id, amount: 2_000_000 }, { envelopeId: food.id, amount: 500_000 }], saveAsTemplate: true });
  await moveMoney(u.id, { fromEnvelopeId: rent.id, toEnvelopeId: food.id, amount: 100_000, date: "2026-12-02" });
  await recordExpense(u.id, { accountId: bank.id, envelopeId: food.id, amount: 50_000, date: "2026-12-03", note: "=HYPERLINK(\"evil\")" });
  await recordTransfer(u.id, { fromAccountId: bank.id, toAccountId: card.id, amount: 10_000, date: "2026-12-04" });
  const bill = await createBill(u.id, { name: "Rent", amount: 2_000_000, envelopeId: rent.id, accountId: bank.id, frequency: "MONTHLY", startDate: "2026-12-05" }, "2026-12-01");
  await markBillPaid(u.id, { billId: bill.id, occurrence: 0, paidOn: "2026-12-05", amount: 2_000_000 });
  await setGoal(u.id, { envelopeId: food.id, targetAmount: 1_000_000, targetDate: "2027-06-30" });
  await createRule(u.id, { text: "tea", envelopeId: food.id });
  await saveMapping(u.id, { bank: "HDFC", dateCol: "Date", descCol: "Narration", debitCol: "Debit", creditCol: "Credit" });
  const p = await previewImport(u.id, { bank: "HDFC", csv: "Date,Narration,Debit,Credit\n05/12/2026,TEA,10,\n" });
  await commitImport(u.id, { rows: p.rows.map((r) => ({ ...r, accountId: bank.id, envelopeId: food.id })) });
  return u;
}

/** Models that hold user data, read from the schema so a new table can't be missed. */
const schemaText = readFileSync(path.resolve(import.meta.dirname, "../../prisma/schema.prisma"), "utf8");
const OWNED_MODELS = [...schemaText.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
  .filter(([, name, body]) => name !== "User" && /^\s+userId\s/m.test(body))
  .map(([, name]) => name);

async function rowsFor(userId: string) {
  const db = prisma as unknown as Record<string, { count(a: object): Promise<number> }>;
  const counts = await Promise.all([
    prisma.user.count({ where: { id: userId } }),
    ...OWNED_MODELS.map((m) => db[m[0].toLowerCase() + m.slice(1)].count({ where: { userId } })),
  ]);
  return counts.reduce((a, b) => a + b, 0);
}

describe("exportData", () => {
  beforeEach(resetDb);

  it("zips one CSV per user-owned table, including every model with a userId in the schema", async () => {
    const u = await populatedUser("a@x.com");
    const files = unzipSync(await exportData(u.id));
    const owned = OWNED_MODELS;
    expect(owned.length).toBeGreaterThan(0);
    for (const model of owned) {
      const snake = model.replace(/[A-Z]/g, (c, i) => (i ? "-" : "") + c.toLowerCase());
      expect(Object.keys(files), `export is missing ${model}`).toContain(`${snake}.csv`);
    }
    expect(Object.keys(files)).toContain("user.csv");
  });

  it("writes the user's rows with a header, and never the password hash", async () => {
    const u = await populatedUser("a@x.com");
    const files = unzipSync(await exportData(u.id));
    const expenses = strFromU8(files["expense.csv"]).trim().split("\n");
    expect(expenses[0].split(",")).toContain("amount");
    expect(expenses).toHaveLength(4); // header + the expense + the bill payment + the imported row
    expect(strFromU8(files["user.csv"])).toContain("a@x.com");
    expect(strFromU8(files["user.csv"])).not.toContain("passwordHash");
  });

  it("exports saved import mappings and imported-row fingerprints", async () => {
    const u = await populatedUser("a@x.com");
    const files = unzipSync(await exportData(u.id));
    expect(strFromU8(files["import-mapping.csv"])).toContain("HDFC");
    expect(strFromU8(files["imported-row.csv"]).trim().split("\n")).toHaveLength(2);
  });

  it("exports bills with subscription flag and last-reviewed date as a plain date", async () => {
    const u = await populatedUser("a@x.com");
    const csv = strFromU8(unzipSync(await exportData(u.id))["bill.csv"]);
    expect(csv.split("\n")[0]).toContain("isSubscription");
    expect(csv).toContain("lastReviewedOn");
    expect(csv).toContain(",2026-12-01,"); // lastReviewedOn = the day the bill was created, no time part
    expect(csv).not.toContain("2026-12-01T");
  });

  it("exports savings goals with a plain target date", async () => {
    const u = await populatedUser("a@x.com");
    const csv = strFromU8(unzipSync(await exportData(u.id))["goal.csv"]);
    expect(csv).toContain("2027-06-30");
    expect(csv).not.toContain("2027-06-30T");
  });

  it("exports categorisation rules", async () => {
    const u = await populatedUser("a@x.com");
    expect(strFromU8(unzipSync(await exportData(u.id))["rule.csv"])).toContain("tea");
  });

  it("exports date-only columns as plain dates", async () => {
    const u = await populatedUser("a@x.com");
    const csv = strFromU8(unzipSync(await exportData(u.id))["income.csv"]);
    expect(csv).toContain("2026-12-01");
    expect(csv).not.toContain("2026-12-01T");
  });

  it("neutralises spreadsheet formulas in text cells", async () => {
    const u = await populatedUser("a@x.com");
    const csv = strFromU8(unzipSync(await exportData(u.id))["expense.csv"]);
    expect(csv).toContain(`"'=HYPERLINK(""evil"")"`);
  });

  it("contains only the requesting user's rows", async () => {
    const a = await populatedUser("a@x.com");
    const b = await populatedUser("b@x.com");
    const files = unzipSync(await exportData(a.id));
    const all = Object.values(files).map((f) => strFromU8(f)).join("\n");
    expect(all).toContain("a@x.com");
    expect(all).not.toContain("b@x.com");
    expect(all).not.toContain(b.id);
  });
});

describe("deleteAccount", () => {
  beforeEach(resetDb);

  it("removes the user and every linked row, leaving other users untouched", async () => {
    const a = await populatedUser("a@x.com");
    const b = await populatedUser("b@x.com");
    const bBefore = await rowsFor(b.id);
    expect(await rowsFor(a.id)).toBeGreaterThan(10);

    await deleteAccount(a.id, "a@x.com");

    expect(await rowsFor(a.id)).toBe(0);
    expect(await rowsFor(b.id)).toBe(bBefore);
  });

  it("needs the user's email typed exactly (ignoring case and spaces), else deletes nothing", async () => {
    const a = await populatedUser("a@x.com");
    const before = await rowsFor(a.id);
    await expect(deleteAccount(a.id, "")).rejects.toThrow("CONFIRMATION_MISMATCH");
    await expect(deleteAccount(a.id, "b@x.com")).rejects.toThrow("CONFIRMATION_MISMATCH");
    expect(await rowsFor(a.id)).toBe(before);
    await deleteAccount(a.id, "  A@X.com ");
    expect(await rowsFor(a.id)).toBe(0);
  });

  it("throws NOT_FOUND for a user that doesn't exist", async () => {
    await expect(deleteAccount("nope", "a@x.com")).rejects.toThrow("NOT_FOUND");
  });
});
