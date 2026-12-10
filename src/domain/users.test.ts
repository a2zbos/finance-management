import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { hasConsent, recordConsent, upsertUser } from "./users";

const V1 = "2026-12-01";

describe("users and consent", () => {
  beforeEach(resetDb);

  it("creates a user once per email (case-insensitive)", async () => {
    const a = await upsertUser({ email: "Joel@Example.com", name: "Joel" });
    const b = await upsertUser({ email: "joel@example.com", name: "Joel J" });
    expect(b.id).toBe(a.id);
    expect(b.isGuest).toBe(false);
  });

  it("has no consent until recorded, then remembers the policy version", async () => {
    const u = await upsertUser({ email: "a@x.com" });
    expect(await hasConsent(u.id, V1)).toBe(false);
    await recordConsent(u.id, V1, new Date("2026-12-10T10:00:00Z"));
    expect(await hasConsent(u.id, V1)).toBe(true);
    expect(await hasConsent(u.id, "2027-01-01")).toBe(false); // new policy needs new consent
  });

  it("recording consent twice is harmless", async () => {
    const u = await upsertUser({ email: "a@x.com" });
    const t = new Date("2026-12-10T10:00:00Z");
    await recordConsent(u.id, V1, t);
    await recordConsent(u.id, V1, t);
    expect(await hasConsent(u.id, V1)).toBe(true);
  });

  it("consent belongs to its user only", async () => {
    const a = await upsertUser({ email: "a@x.com" });
    const b = await upsertUser({ email: "b@x.com" });
    await recordConsent(a.id, V1, new Date("2026-12-10T10:00:00Z"));
    expect(await hasConsent(b.id, V1)).toBe(false);
  });
});
