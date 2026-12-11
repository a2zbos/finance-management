import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "../../test/reset-db";
import { createEnvelope, deleteEnvelope } from "./envelopes";
import { previewImport, saveMapping } from "./csvImport";
import { createRule, deleteRule, editRule, listRules, moveRule, suggestEnvelope } from "./rules";
import { upsertUser } from "./users";

vi.setConfig({ testTimeout: 30_000 });

describe("categorisation rules", () => {
  let u: string, eat: string, groc: string;
  beforeEach(async () => {
    await resetDb();
    u = (await upsertUser({ email: "a@x.com" })).id;
    eat = (await createEnvelope(u, "Eating Out")).id;
    groc = (await createEnvelope(u, "Groceries")).id;
  });
  const texts = async () => (await listRules(u)).map((r) => r.text);

  it("matches 'contains' case-insensitively and the first rule in priority order wins", async () => {
    await createRule(u, { text: "swiggy", envelopeId: eat });
    await createRule(u, { text: "SWIGGY INSTAMART", envelopeId: groc });
    const rules = await listRules(u);
    expect(suggestEnvelope(rules, "UPI-Swiggy Instamart 123")).toBe(eat); // first rule wins
    expect(suggestEnvelope(rules, "ZOMATO")).toBeUndefined();
    await moveRule(u, rules[1].id, "up");
    expect(suggestEnvelope(await listRules(u), "UPI-Swiggy Instamart 123")).toBe(groc);
  });

  it("reorders: moving the first rule up or the last down does nothing", async () => {
    const a = await createRule(u, { text: "a", envelopeId: eat });
    const b = await createRule(u, { text: "b", envelopeId: eat });
    await moveRule(u, a.id, "up");
    await moveRule(u, b.id, "down");
    expect(await texts()).toEqual(["a", "b"]);
    await moveRule(u, a.id, "down");
    expect(await texts()).toEqual(["b", "a"]);
  });

  it("edits and deletes a rule", async () => {
    const r = await createRule(u, { text: "uber", envelopeId: eat });
    await editRule(u, r.id, { text: " ola ", envelopeId: groc });
    expect(await listRules(u)).toMatchObject([{ text: "ola", envelopeId: groc }]);
    await deleteRule(u, r.id);
    expect(await listRules(u)).toHaveLength(0);
    await expect(deleteRule(u, r.id)).rejects.toThrow("NOT_FOUND");
  });

  it("rejects blank text and an envelope that isn't yours; deleting an envelope removes its rules", async () => {
    await expect(createRule(u, { text: "  ", envelopeId: eat })).rejects.toThrow();
    const other = await upsertUser({ email: "b@x.com" });
    const theirs = await createEnvelope(other.id, "Mine");
    await expect(createRule(u, { text: "x", envelopeId: theirs.id })).rejects.toThrow("NOT_FOUND");
    await createRule(u, { text: "x", envelopeId: eat });
    await deleteEnvelope(u, eat);
    expect(await listRules(u)).toHaveLength(0);
  });

  it("is per-user: another user can't see, edit, move or delete my rules", async () => {
    const r = await createRule(u, { text: "x", envelopeId: eat });
    const b = (await upsertUser({ email: "b@x.com" })).id;
    expect(await listRules(b)).toHaveLength(0);
    await expect(editRule(b, r.id, { text: "y", envelopeId: eat })).rejects.toThrow("NOT_FOUND");
    await expect(moveRule(b, r.id, "up")).rejects.toThrow("NOT_FOUND");
    await expect(deleteRule(b, r.id)).rejects.toThrow("NOT_FOUND");
  });

  it("import preview pre-assigns the envelope from the first matching rule", async () => {
    await createRule(u, { text: "swiggy", envelopeId: eat });
    await saveMapping(u, { bank: "HDFC", dateCol: "Date", descCol: "Narration", debitCol: "Debit", creditCol: "Credit" });
    const p = await previewImport(u, { bank: "HDFC", csv: "Date,Narration,Debit,Credit\n05/12/2026,SWIGGY ORDER,10,\n05/12/2026,Other,10,\n" });
    expect(p.rows.map((r) => r.envelopeId)).toEqual([eat, undefined]);
  });
});
