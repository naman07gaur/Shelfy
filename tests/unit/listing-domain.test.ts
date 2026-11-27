import { describe, expect, it } from "vitest";
import {
  bandSteps,
  isWithinBand,
  toPercent,
  valuate,
  type ValuationRuleData,
} from "@/server/domain/valuation";
import { authorKey, titleKey } from "@/server/domain/normalize";
import { CONDITION_FACTORS, VALUATION_DEFAULTS } from "@/config/business-defaults";

const rule: ValuationRuleData = {
  version: 1,
  baseFactorPct: toPercent(VALUATION_DEFAULTS.baseFactor),
  conditionFactorsPct: {
    LIKE_NEW: toPercent(CONDITION_FACTORS.LIKE_NEW),
    VERY_GOOD: toPercent(CONDITION_FACTORS.VERY_GOOD),
    GOOD: toPercent(CONDITION_FACTORS.GOOD),
    ACCEPTABLE: toPercent(CONDITION_FACTORS.ACCEPTABLE),
    POOR: toPercent(CONDITION_FACTORS.POOR),
  },
  adjustPercent: toPercent(VALUATION_DEFAULTS.adjustPct),
  roundTo: VALUATION_DEFAULTS.roundTo,
  minValue: VALUATION_DEFAULTS.minValue,
  mrpMinPaise: VALUATION_DEFAULTS.mrpMinPaise,
  mrpMaxPaise: VALUATION_DEFAULTS.mrpMaxPaise,
};

const v = (rupees: number, condition: keyof typeof CONDITION_FACTORS, categoryFactorPct = 100) => {
  const r = valuate(rule, { mrpPaise: rupees * 100, condition, categoryFactorPct });
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe("valuation (PRODUCT_SPEC §4.2)", () => {
  it("₹599 Very Good → 300 suggested, 270–330 allowed (the brief's example)", () => {
    expect(v(599, "VERY_GOOD")).toEqual({ ruleVersion: 1, suggested: 300, min: 270, max: 330 });
  });

  it.each([
    [599, "LIKE_NEW", 360, 320, 400], // 359.4 → 360; 324 → 320; 396 → 400
    [599, "GOOD", 240, 210, 270], // 239.6 → 240
    [599, "ACCEPTABLE", 180, 160, 200], // 179.7 → 180; 162 → 160; 198 → 200
    [599, "POOR", 90, 80, 100], // 89.85 → 90; 81 → 80; 99 → 100
    [350, "VERY_GOOD", 180, 160, 200], // 175 → 180 (half rounds up)
    [349, "VERY_GOOD", 170, 150, 190], // 174.5 → 170
    [10000, "LIKE_NEW", 6000, 5400, 6600],
  ] as const)("₹%i %s → %i (%i–%i)", (mrp, cond, suggested, min, max) => {
    expect(v(mrp, cond)).toMatchObject({ suggested, min, max });
  });

  it("never goes below the minimum value, even at the bottom of the band", () => {
    // ₹50 Poor → 7.5 → rounds to 10, lifted to 20; band floor clamped to 20.
    expect(v(50, "POOR")).toMatchObject({ suggested: 20, min: 20, max: 30 });
  });

  it("applies category factors", () => {
    expect(v(599, "VERY_GOOD", 120)).toMatchObject({ suggested: 360 }); // 359.4
    expect(v(599, "VERY_GOOD", 80)).toMatchObject({ suggested: 240 }); // 239.6
  });

  it("enforces the MRP range and integer paise", () => {
    const at = (mrpPaise: number) =>
      valuate(rule, { mrpPaise, condition: "GOOD", categoryFactorPct: 100 });
    expect(at(4999)).toEqual({ ok: false, error: "MRP_TOO_LOW" });
    expect(at(1_000_001)).toEqual({ ok: false, error: "MRP_TOO_HIGH" });
    expect(at(5000.5)).toEqual({ ok: false, error: "MRP_NOT_INTEGER" });
    expect(at(5000).ok).toBe(true);
    expect(at(1_000_000).ok).toBe(true);
  });

  it("only ever produces whole credits", () => {
    for (let rupees = 50; rupees <= 10000; rupees += 37) {
      for (const c of ["LIKE_NEW", "VERY_GOOD", "GOOD", "ACCEPTABLE", "POOR"] as const) {
        const r = v(rupees, c);
        for (const n of [r.suggested, r.min, r.max]) expect(Number.isInteger(n)).toBe(true);
        expect(r.min).toBeLessThanOrEqual(r.suggested);
        expect(r.max).toBeGreaterThanOrEqual(r.suggested);
        expect(r.min).toBeGreaterThanOrEqual(rule.minValue);
      }
    }
  });

  it("checks chosen values against the band", () => {
    const band = v(599, "VERY_GOOD");
    expect(isWithinBand(band, 270)).toBe(true);
    expect(isWithinBand(band, 330)).toBe(true);
    expect(isWithinBand(band, 331)).toBe(false);
    expect(isWithinBand(band, 269)).toBe(false);
    expect(isWithinBand(band, 300.5)).toBe(false);
    expect(bandSteps(band, 10)).toEqual([270, 280, 290, 300, 310, 320, 330]);
  });

  it("refuses factors finer than 1%", () => {
    expect(() => toPercent(0.155)).toThrow();
    expect(toPercent(0.15)).toBe(15);
  });
});

describe("normalization", () => {
  it.each([
    ["The Alchemist", "alchemist"],
    ["the alchemist: a fable about following your dream", "alchemist"],
    ["Atomic Habits (Paperback)", "atomic habits"],
    ["Harry Potter & the Philosopher’s Stone", "harry potter and the philosopher s stone"],
    ["  Deep   Work ", "deep work"],
    ["Café Society", "cafe society"],
    ["A Suitable Boy", "suitable boy"],
  ])("title %j → %j", (input, key) => expect(titleKey(input)).toBe(key));

  it.each([
    ["James Clear", "clear james"],
    ["Clear, James", "clear james"],
    ["J. K. Rowling", "jk rowling"],
    ["J.K. Rowling", "jk rowling"],
    ["JK Rowling", "jk rowling"],
    ["R.K. Narayan", "narayan rk"],
    ["Gabriel García Márquez", "gabriel garcia marquez"],
  ])("author %j → %j", (input, key) => expect(authorKey(input)).toBe(key));
});
