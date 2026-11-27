import { describe, expect, it } from "vitest";
import { COVER_TONES, coverToneFor } from "@/lib/cover-tone";
import { CONDITIONS } from "@/lib/conditions";
import { CONDITION_FACTORS, CREDIT_PACKAGES, VALUATION_DEFAULTS } from "@/config/business-defaults";
import { SAMPLE_SHELF } from "@/content/sample-shelf";
import { logInSchema, resetPasswordSchema, signUpSchema } from "@/lib/validation/auth";

describe("coverToneFor", () => {
  it("is deterministic and always returns a palette tone", () => {
    expect(coverToneFor("abc")).toBe(coverToneFor("abc"));
    for (const seed of ["a", "b", "listing_123", "", "💡"]) {
      expect(COVER_TONES).toContain(coverToneFor(seed));
    }
  });
});

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("cover tone contrast", () => {
  it.each(COVER_TONES)("$name cover text meets WCAG AA", (tone) => {
    const text = tone.light ? "#252721" : "#FFFFFF";
    expect(contrast(tone.bg, text)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("business defaults", () => {
  it("has a factor for every condition, decreasing with condition level", () => {
    const factors = [...CONDITIONS]
      .sort((a, b) => b.level - a.level)
      .map((c) => CONDITION_FACTORS[c.value]);
    expect(factors).toHaveLength(5);
    for (let i = 1; i < factors.length; i++) expect(factors[i]).toBeLessThan(factors[i - 1]);
  });

  it("credit packages keep the 10% platform margin and are integers", () => {
    for (const p of CREDIT_PACKAGES) {
      expect(Number.isInteger(p.credits)).toBe(true);
      expect(Number.isInteger(p.pricePaise)).toBe(true);
      expect(p.credits).toBe((p.pricePaise / 100) * 0.9);
    }
  });

  it("sample shelf values are whole credits, multiples of the rounding step", () => {
    for (const b of SAMPLE_SHELF) {
      expect(Number.isInteger(b.creditValue)).toBe(true);
      expect(b.creditValue % VALUATION_DEFAULTS.roundTo).toBe(0);
      expect(b.id.startsWith("sample-")).toBe(true);
    }
  });
});

describe("auth validation", () => {
  it("normalises email and requires a city on sign-up", () => {
    const ok = signUpSchema.safeParse({
      name: " Aanya ",
      email: " Aanya@Example.COM ",
      password: "longenough",
      cityId: "c1",
    });
    expect(ok.success && ok.data.email).toBe("aanya@example.com");
    expect(ok.success && ok.data.name).toBe("Aanya");
    expect(
      signUpSchema.safeParse({ name: "Aanya", email: "a@b.co", password: "longenough", cityId: "" })
        .success,
    ).toBe(false);
  });
  it("rejects short passwords and mismatched confirmations", () => {
    expect(
      signUpSchema.safeParse({ name: "Al", email: "a@b.co", password: "short", cityId: "c" })
        .success,
    ).toBe(false);
    const r = resetPasswordSchema.safeParse({
      password: "longenough",
      confirm: "different",
      token: "t",
    });
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0].path).toEqual(["confirm"]);
  });
  it("rejects invalid emails on log-in", () => {
    expect(logInSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
  });
});
