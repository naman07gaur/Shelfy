import { describe, expect, it } from "vitest";
import { formatCredits, formatDistance, formatRupees, possessive } from "@/lib/format";

describe("formatCredits", () => {
  it("formats integers with Indian grouping", () => {
    expect(formatCredits(300)).toBe("300");
    expect(formatCredits(125000)).toBe("1,25,000");
  });
  it("rejects fractional credits", () => {
    expect(() => formatCredits(299.5)).toThrow();
  });
});

describe("formatRupees", () => {
  it("formats paise as rupees", () => {
    expect(formatRupees(59900)).toBe("₹599");
    expect(formatRupees(100000)).toBe("₹1,000");
    expect(formatRupees(59950)).toBe("₹599.50");
  });
});

describe("formatDistance", () => {
  it("is deliberately coarse", () => {
    expect(formatDistance(0.3)).toBe("< 2 km");
    expect(formatDistance(4.4)).toBe("~4 km");
    expect(formatDistance(12.8)).toBe("~15 km");
    expect(formatDistance(11.9)).toBe("~10 km");
  });
  it("returns null for missing or invalid input", () => {
    expect(formatDistance(null)).toBeNull();
    expect(formatDistance(undefined)).toBeNull();
    expect(formatDistance(Number.NaN)).toBeNull();
    expect(formatDistance(-1)).toBeNull();
  });
});

describe("possessive", () => {
  it("handles names ending in s", () => {
    expect(possessive("Aanya")).toBe("Aanya’s");
    expect(possessive("James")).toBe("James’");
  });
});
