import { describe, expect, it } from "vitest";
import { formatRupees, rupeesToPaise } from "./money";

describe("money", () => {
  it("formats paise with Indian grouping", () => {
    expect(formatRupees(10000000)).toBe("₹1,00,000.00");
    expect(formatRupees(123456789)).toBe("₹12,34,567.89");
    expect(formatRupees(5)).toBe("₹0.05");
    expect(formatRupees(-250000)).toBe("-₹2,500.00");
  });
  it("parses rupee input to integer paise", () => {
    expect(rupeesToPaise("1,00,000")).toBe(10000000);
    expect(rupeesToPaise("12.5")).toBe(1250);
    expect(rupeesToPaise("0.07")).toBe(7);
    expect(rupeesToPaise("19.99")).toBe(1999);
  });
  it("rejects bad input", () => {
    expect(() => rupeesToPaise("abc")).toThrow();
    expect(() => rupeesToPaise("1.234")).toThrow();
    expect(() => rupeesToPaise("")).toThrow();
  });
});
