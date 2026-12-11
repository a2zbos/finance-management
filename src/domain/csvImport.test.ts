import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "../../test/reset-db";
import { createAccount } from "./accounts";
import { createEnvelope } from "./envelopes";
import { accountBalances, envelopeBalances, listExpenses } from "./spending";
import { commitImport, csvHeaders, getMapping, previewImport, saveMapping } from "./csvImport";
import { upsertUser } from "./users";

vi.setConfig({ testTimeout: 30_000 });

const MAP = { bank: "HDFC", dateCol: "Date", descCol: "Narration", debitCol: "Debit", creditCol: "Credit" };
const CSV = [
  "Date,Narration,Debit,Credit",
  '05/12/2026,"SWIGGY, ORDER 1",450.50,',
  "06/12/2026,SALARY ACME,,50000.00",
  "07/12/2026,Rent  Payment,20000,",
].join("\n");

describe("csv import", () => {
  let u: string, bank: string, food: string;
  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    bank = (await createAccount(u, { name: "Bank", type: "BANK", openingBalance: 0 })).id;
    food = (await createEnvelope(u, "Food")).id;
  });

  const commitAll = async (csv = CSV) => {
    const p = await previewImport(u, { bank: "HDFC", csv });
    return commitImport(u, {
      rows: p.rows.filter((r) => !r.duplicate && !r.error).map((r) => ({ ...r, accountId: bank, envelopeId: r.kind === "expense" ? food : undefined })),
    });
  };

  it("lists headers, and saves a mapping per bank that preview reuses", async () => {
    expect(csvHeaders(CSV)).toEqual(["Date", "Narration", "Debit", "Credit"]);
    await expect(previewImport(u, { bank: "HDFC", csv: CSV })).rejects.toThrow("NO_MAPPING");
    await saveMapping(u, MAP);
    expect(await getMapping(u, "HDFC")).toMatchObject(MAP);
    const p = await previewImport(u, { bank: "HDFC", csv: CSV });
    expect(p.rows.map((r) => [r.date, r.amount, r.kind, r.description])).toEqual([
      ["2026-12-05", 45050, "expense", "SWIGGY, ORDER 1"],
      ["2026-12-06", 5000000, "income", "SALARY ACME"],
      ["2026-12-07", 2000000, "expense", "Rent  Payment"],
    ]);
  });

  it("a mapping passed to preview is saved; another bank is separate; mapping to a missing column fails", async () => {
    await previewImport(u, { bank: "HDFC", csv: CSV, mapping: MAP });
    expect(await getMapping(u, "HDFC")).not.toBeNull();
    expect(await getMapping(u, "SBI")).toBeNull();
    await expect(previewImport(u, { bank: "SBI", csv: CSV, mapping: { ...MAP, bank: "SBI", debitCol: "Nope" } })).rejects.toThrow("BAD_MAPPING");
    expect(await getMapping(u, "SBI")).toBeNull(); // a bad mapping isn't saved
  });

  it("marks bad rows with an error instead of failing the file", async () => {
    await saveMapping(u, MAP);
    const p = await previewImport(u, { bank: "HDFC", csv: "Date,Narration,Debit,Credit\n99/99/2026,x,1,\n05/12/2026,y,,\n05/12/2026,z,abc," });
    expect(p.rows.map((r) => !!r.error)).toEqual([true, true, true]);
  });

  it("accepts signed amounts such as -450.00", async () => {
    await saveMapping(u, MAP);
    const p = await previewImport(u, { bank: "HDFC", csv: "Date,Narration,Debit,Credit\n05/12/2026,TEA,-450.00,\n" });
    expect(p.rows[0]).toMatchObject({ amount: 45000, kind: "expense" });
    expect(p.rows[0].error).toBeUndefined();
  });

  it("commit saves debits as expenses and credits as income; nothing is saved by preview", async () => {
    await saveMapping(u, MAP);
    await previewImport(u, { bank: "HDFC", csv: CSV });
    expect(await listExpenses(u)).toHaveLength(0);
    await commitAll();
    expect((await listExpenses(u)).map((e) => e.amount).sort()).toEqual([2000000, 45050]);
    expect((await accountBalances(u))[0].balance).toBe(5000000 - 45050 - 2000000);
    expect((await envelopeBalances(u))[0].balance).toBe(-2045050);
  });

  it("re-importing the same file skips every row; the same row twice in one file is kept both times", async () => {
    await saveMapping(u, MAP);
    await commitAll();
    const again = await previewImport(u, { bank: "HDFC", csv: CSV });
    expect(again.rows.every((r) => r.duplicate)).toBe(true);
    expect((await commitImport(u, { rows: again.rows.map((r) => ({ ...r, accountId: bank, envelopeId: food })) })).saved).toBe(0);
    expect(await listExpenses(u)).toHaveLength(2);

    const twice = "Date,Narration,Debit,Credit\n01/12/2026,TEA,10,\n01/12/2026,tea ,10,";
    const p = await previewImport(u, { bank: "HDFC", csv: twice });
    expect(p.rows.map((r) => r.duplicate)).toEqual([false, false]);
    expect(p.rows[0].fingerprint).not.toBe(p.rows[1].fingerprint);
  });

  it("commit re-checks duplicates, and rejects an expense with no envelope or another user's account", async () => {
    await saveMapping(u, MAP);
    const p = await previewImport(u, { bank: "HDFC", csv: CSV });
    const rows = p.rows.map((r) => ({ ...r, accountId: bank, envelopeId: food }));
    await commitImport(u, { rows });
    expect((await commitImport(u, { rows })).saved).toBe(0); // stale preview
    const exp = rows.find((r) => r.kind === "expense")!;
    await expect(commitImport(u, { rows: [{ ...exp, fingerprint: "new", envelopeId: undefined, accountId: bank }] })).rejects.toThrow("MISSING_ENVELOPE");
    const other = await upsertUser({ email: "b@x.com" });
    const theirs = (await createAccount(other.id, { name: "X", type: "BANK", openingBalance: 0 })).id;
    await expect(commitImport(u, { rows: [{ ...exp, fingerprint: "new2", accountId: theirs, envelopeId: food }] })).rejects.toThrow("NOT_FOUND");
  });

  it("is per-user: another user's fingerprints and mappings don't affect me", async () => {
    await saveMapping(u, MAP);
    await commitAll();
    const b = (await upsertUser({ email: "b@x.com" })).id;
    expect(await getMapping(b, "HDFC")).toBeNull();
    await saveMapping(b, MAP);
    expect((await previewImport(b, { bank: "HDFC", csv: CSV })).rows.some((r) => r.duplicate)).toBe(false);
  });
});
