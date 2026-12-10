import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../../test/reset-db";
import { hasConsent, recordConsent, registerUser, upsertUser, verifyPassword } from "./users";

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

describe("password accounts", () => {
  beforeEach(resetDb);
  const allow = "a@x.com,b@x.com";

  it("registers an allowlisted email and verifies the password", async () => {
    const u = await registerUser({ email: "A@x.com", name: "A", password: "correct horse", allowlist: allow });
    expect(u.email).toBe("a@x.com");
    expect((await verifyPassword("a@X.com", "correct horse"))?.id).toBe(u.id);
  });

  it("rejects a wrong password and unknown email", async () => {
    await registerUser({ email: "a@x.com", password: "correct horse", allowlist: allow });
    expect(await verifyPassword("a@x.com", "wrong")).toBeNull();
    expect(await verifyPassword("nobody@x.com", "correct horse")).toBeNull();
  });

  it("refuses emails not on the allowlist", async () => {
    await expect(
      registerUser({ email: "c@x.com", password: "correct horse", allowlist: allow }),
    ).rejects.toThrow("NOT_INVITED");
  });

  it("refuses a second registration and short passwords", async () => {
    await registerUser({ email: "a@x.com", password: "correct horse", allowlist: allow });
    await expect(
      registerUser({ email: "a@x.com", password: "another pass", allowlist: allow }),
    ).rejects.toThrow("EMAIL_TAKEN");
    await expect(
      registerUser({ email: "b@x.com", password: "short", allowlist: allow }),
    ).rejects.toThrow("WEAK_PASSWORD");
  });
});
