import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { upsertUser } from "./users";
import { createAccount, deleteAccount, listAccounts, updateAccount } from "./accounts";

describe("accounts", () => {
  let a: string, b: string;
  beforeEach(async () => {
    await resetDb();
    a = (await upsertUser({ email: "a@x.com" })).id;
    b = (await upsertUser({ email: "b@x.com" })).id;
  });

  it("creates, lists, edits and deletes with opening balance in paise", async () => {
    const acc = await createAccount(a, { name: "HDFC", type: "BANK", openingBalance: 150000 });
    expect((await listAccounts(a)).map((x) => [x.name, x.type, x.openingBalance])).toEqual([["HDFC", "BANK", 150000]]);
    await updateAccount(a, acc.id, { name: "HDFC Savings", type: "CARD", openingBalance: -5000 });
    expect((await listAccounts(a)).map((x) => [x.name, x.type, x.openingBalance])).toEqual([["HDFC Savings", "CARD", -5000]]);
    await deleteAccount(a, acc.id);
    expect(await listAccounts(a)).toEqual([]);
  });

  it("rejects blank names, bad types and non-integer balances", async () => {
    await expect(createAccount(a, { name: " ", type: "BANK", openingBalance: 0 })).rejects.toThrow();
    await expect(createAccount(a, { name: "X", type: "WALLET" as never, openingBalance: 0 })).rejects.toThrow();
    await expect(createAccount(a, { name: "X", type: "CASH", openingBalance: 1.5 })).rejects.toThrow();
  });

  it("isolates users: B cannot see, edit or delete A's account", async () => {
    const acc = await createAccount(a, { name: "HDFC", type: "BANK", openingBalance: 100 });
    expect(await listAccounts(b)).toEqual([]);
    await expect(updateAccount(b, acc.id, { name: "Hacked", type: "BANK", openingBalance: 0 })).rejects.toThrow("NOT_FOUND");
    await expect(deleteAccount(b, acc.id)).rejects.toThrow("NOT_FOUND");
    expect((await listAccounts(a))[0].name).toBe("HDFC");
  });
});

describe("account limits", () => {
  it("rejects an opening balance beyond the DB integer range", async () => {
    await resetDb();
    const u = (await upsertUser({ email: "a@x.com" })).id;
    await expect(createAccount(u, { name: "Big", type: "BANK", openingBalance: 2_147_483_648 })).rejects.toThrow();
  });
});
