import { describe, expect, it } from "vitest";
import { occurrenceDate } from "./schedule";

const dates = (start: string, f: Parameters<typeof occurrenceDate>[1], n: number) =>
  Array.from({ length: n }, (_, k) => occurrenceDate(start, f, k));

describe("occurrenceDate", () => {
  it("weekly steps 7 days, across a month and year end", () => {
    expect(dates("2026-12-24", "WEEKLY", 3)).toEqual(["2026-12-24", "2026-12-31", "2027-01-07"]);
  });
  it("monthly keeps the original day, falling on the last day of shorter months", () => {
    expect(dates("2027-01-31", "MONTHLY", 5)).toEqual([
      "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31",
    ]);
    expect(occurrenceDate("2027-01-30", "MONTHLY", 1)).toBe("2027-02-28");
    expect(occurrenceDate("2027-01-29", "MONTHLY", 1)).toBe("2027-02-28");
    expect(occurrenceDate("2028-01-29", "MONTHLY", 1)).toBe("2028-02-29"); // leap year
  });
  it("monthly rolls over the year", () => {
    expect(dates("2026-11-15", "MONTHLY", 3)).toEqual(["2026-11-15", "2026-12-15", "2027-01-15"]);
  });
  it("quarterly steps 3 months", () => {
    expect(dates("2027-01-31", "QUARTERLY", 4)).toEqual(["2027-01-31", "2027-04-30", "2027-07-31", "2027-10-31"]);
  });
  it("yearly steps 12 months; 29 Feb falls on 28 Feb in non-leap years", () => {
    expect(dates("2028-02-29", "YEARLY", 3)).toEqual(["2028-02-29", "2029-02-28", "2030-02-28"]);
    expect(occurrenceDate("2028-02-29", "YEARLY", 4)).toBe("2032-02-29");
  });
});
