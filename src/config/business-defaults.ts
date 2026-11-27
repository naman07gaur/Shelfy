/**
 * THE single source of default business numbers.
 *
 * These values seed the database configuration tables (PlatformConfig, ValuationRule,
 * CreditPackage). At runtime, services read the *database* values so admins can tune
 * them without a deploy. Nothing else in the codebase may hardcode these numbers.
 *
 * See docs/PRODUCT_SPEC.md §4 and §8.
 */

export const CONDITION_FACTORS = {
  LIKE_NEW: 0.6,
  VERY_GOOD: 0.5,
  GOOD: 0.4,
  ACCEPTABLE: 0.3,
  POOR: 0.15,
} as const;

export const VALUATION_DEFAULTS = {
  baseFactor: 1.0,
  conditionFactors: CONDITION_FACTORS,
  /** Owner may move the suggested value ±10%. */
  adjustPct: 0.1,
  /** Values are rounded to the nearest multiple of this. */
  roundTo: 10,
  /** Minimum credit value of any listing. */
  minValue: 20,
  /** Allowed MRP range, in paise (₹50 – ₹10,000). */
  mrpMinPaise: 50_00,
  mrpMaxPaise: 10_000_00,
} as const;

export const WALLET_DEFAULTS = {
  /** One-time PROMO_GRANT after email verification (decision 8.1). */
  starterCredits: 150,
} as const;

export const EXCHANGE_DEFAULTS = {
  /** Unanswered requests/proposals expire after this many days. */
  requestExpiryDays: 7,
  /** After the first handover confirmation, auto-complete after this many days unless disputed (decision 8.3). */
  autoCompleteDays: 7,
} as const;

export const LISTING_DEFAULTS = {
  maxPhotos: 8,
  maxPhotoBytes: 8 * 1024 * 1024,
} as const;

/** Prices in paise. Shown as "Coming soon" until a payment gateway exists. */
export const CREDIT_PACKAGES = [
  { pricePaise: 100_00, credits: 90 },
  { pricePaise: 200_00, credits: 180 },
  { pricePaise: 500_00, credits: 450 },
  { pricePaise: 1_000_00, credits: 900 },
] as const;
