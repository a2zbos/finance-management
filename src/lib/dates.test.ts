import { describe, expect, it } from "vitest";
import { istDate, formatIstDate } from "./dates";

describe("dates", () => {
  it("uses the IST calendar day, not UTC", () => {
    // 20:00 UTC on 31 Jan = 01:30 IST on 1 Feb
    expect(istDate(new Date("2026-01-31T20:00:00Z"))).toBe("2026-02-01");
    expect(istDate(new Date("2026-01-31T18:00:00Z"))).toBe("2026-01-31");
  });
  it("formats a calendar date for display", () => {
    expect(formatIstDate("2026-02-01")).toBe("1 Feb 2026");
  });
});

describe("addDays and daysBetween", () => {
  it("add across month and year ends", async () => {
    const { addDays, daysBetween } = await import("./dates");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(daysBetween("2027-01-02", "2026-12-30")).toBe(-3);
  });
});
