import { describe, expect, it } from "vitest";
import { isAllowed } from "./allowlist";

describe("allowlist", () => {
  const list = " A@x.com, b@y.com ,";
  it("matches case-insensitively and ignores whitespace", () => {
    expect(isAllowed("a@x.com", list)).toBe(true);
    expect(isAllowed("B@Y.COM", list)).toBe(true);
  });
  it("refuses others, empty list and missing email", () => {
    expect(isAllowed("c@z.com", list)).toBe(false);
    expect(isAllowed("a@x.com", "")).toBe(false);
    expect(isAllowed("a@x.com", undefined)).toBe(false);
    expect(isAllowed(null, list)).toBe(false);
  });
});
