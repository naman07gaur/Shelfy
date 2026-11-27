/**
 * Listing valuation — docs/PRODUCT_SPEC.md §4.2. Pure; no I/O.
 *
 *   raw       = MRP(₹) × condition × category × base
 *   suggested = max(minValue, roundToNearest(raw, roundTo))
 *   band      = [max(minValue, roundDown(suggested × (1 − adjust))), roundUp(suggested × (1 + adjust))]
 *
 * All factors are integer percentages and MRP is integer paise, so the maths is exact
 * (BigInt) and the same inputs always produce the same credits on client and server.
 */

export const CONDITION_KEYS = ["LIKE_NEW", "VERY_GOOD", "GOOD", "ACCEPTABLE", "POOR"] as const;
export type ConditionKey = (typeof CONDITION_KEYS)[number];

export type ValuationRuleData = {
  version: number;
  baseFactorPct: number;
  conditionFactorsPct: Record<ConditionKey, number>;
  adjustPercent: number;
  roundTo: number;
  minValue: number;
  mrpMinPaise: number;
  mrpMaxPaise: number;
};

export type ValuationInput = {
  mrpPaise: number;
  condition: ConditionKey;
  /** Category modifier as a percentage; 100 = no change. */
  categoryFactorPct: number;
};

export type Valuation = {
  ruleVersion: number;
  suggested: number;
  min: number;
  max: number;
};

export type ValuationError = "MRP_NOT_INTEGER" | "MRP_TOO_LOW" | "MRP_TOO_HIGH";

const big = BigInt;

/** n / d rounded half-up, for non-negative BigInts. */
function divRound(n: bigint, d: bigint) {
  return (n * 2n + d) / (2n * d);
}

export function valuate(
  rule: ValuationRuleData,
  input: ValuationInput,
): { ok: true; value: Valuation } | { ok: false; error: ValuationError } {
  const { mrpPaise, condition, categoryFactorPct } = input;
  if (!Number.isInteger(mrpPaise)) return { ok: false, error: "MRP_NOT_INTEGER" };
  if (mrpPaise < rule.mrpMinPaise) return { ok: false, error: "MRP_TOO_LOW" };
  if (mrpPaise > rule.mrpMaxPaise) return { ok: false, error: "MRP_TOO_HIGH" };

  const step = big(rule.roundTo);
  // credits = paise/100 × c/100 × k/100 × b/100  → numerator over 10^8
  const numerator =
    big(mrpPaise) *
    big(rule.conditionFactorsPct[condition]) *
    big(categoryFactorPct) *
    big(rule.baseFactorPct);
  const denominator = 100_000_000n;

  const rounded = divRound(numerator, denominator * step) * step;
  const suggested = Math.max(rule.minValue, Number(rounded));

  const s = big(suggested);
  const lowRaw = s * big(100 - rule.adjustPercent); // ×100
  const highRaw = s * big(100 + rule.adjustPercent); // ×100
  const unit = 100n * step;
  const min = Math.max(rule.minValue, Number((lowRaw / unit) * step));
  const max = Number(((highRaw + unit - 1n) / unit) * step);

  return { ok: true, value: { ruleVersion: rule.version, suggested, min, max } };
}

/** Allowed values the owner can pick: every `roundTo` step inside the band. */
export function bandSteps(v: Valuation, roundTo: number): number[] {
  const out: number[] = [];
  for (let x = v.min; x <= v.max; x += roundTo) out.push(x);
  if (out.at(-1) !== v.max) out.push(v.max);
  return out;
}

export function isWithinBand(v: Valuation, chosen: number) {
  return Number.isInteger(chosen) && chosen >= v.min && chosen <= v.max;
}

/** Decimal factor (e.g. 0.15) → integer percent; rejects factors finer than 1%. */
export function toPercent(factor: number): number {
  const pct = Math.round(factor * 100);
  if (Math.abs(pct - factor * 100) > 1e-9) throw new Error(`Factor ${factor} is finer than 1%`);
  return pct;
}
