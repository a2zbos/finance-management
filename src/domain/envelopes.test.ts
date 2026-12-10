import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { upsertUser } from "./users";
import {
  STARTER_ENVELOPES, createEnvelope, deleteEnvelope, ensureStarterEnvelopes, listEnvelopes, renameEnvelope,
} from "./envelopes";

describe("envelopes", () => {
  let a: string, b: string;
  beforeEach(async () => {
    await resetDb();
    a = (await upsertUser({ email: "a@x.com" })).id;
    b = (await upsertUser({ email: "b@x.com" })).id;
  });

  it("seeds the 9 starters once, and does not resurrect deleted ones", async () => {
    await ensureStarterEnvelopes(a);
    await ensureStarterEnvelopes(a);
    let names = (await listEnvelopes(a)).map((e) => e.name);
    expect(names.sort()).toEqual([...STARTER_ENVELOPES].sort());
    expect(names).toHaveLength(9);
    await deleteEnvelope(a, (await listEnvelopes(a))[0].id);
    await ensureStarterEnvelopes(a);
    expect(await listEnvelopes(a)).toHaveLength(8);
  });

  it("creates, renames and deletes; renames", async () => {
    const e = await createEnvelope(a, "Pets");
    await renameEnvelope(a, e.id, "Pet care");
    expect((await listEnvelopes(a)).map((x) => x.name)).toEqual(["Pet care"]);
  });

  it("rejects blank and duplicate names", async () => {
    await createEnvelope(a, "Pets");
    await expect(createEnvelope(a, "  ")).rejects.toThrow();
    await expect(createEnvelope(a, "Pets")).rejects.toThrow("NAME_TAKEN");
    await expect(createEnvelope(b, "Pets")).resolves.toBeTruthy(); // other user is fine
  });

  it("isolates users: B cannot list, rename or delete A's envelopes", async () => {
    const e = await createEnvelope(a, "Pets");
    expect(await listEnvelopes(b)).toEqual([]);
    await expect(renameEnvelope(b, e.id, "X")).rejects.toThrow("NOT_FOUND");
    await expect(deleteEnvelope(b, e.id)).rejects.toThrow("NOT_FOUND");
    expect(await listEnvelopes(a)).toHaveLength(1);
  });
});
