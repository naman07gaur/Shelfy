import {
  CONDITION_FACTORS,
  EXCHANGE_DEFAULTS,
  LISTING_DEFAULTS,
  VALUATION_DEFAULTS,
  WALLET_DEFAULTS,
} from "./business-defaults";
import { toPercent, type ValuationRuleData } from "@/server/domain/valuation";

/** PlatformConfig keys and their seeded defaults. Values live in the database at runtime. */
export const PLATFORM_CONFIG_DEFAULTS = {
  "listing.maxPhotos": LISTING_DEFAULTS.maxPhotos,
  "listing.maxPhotoBytes": LISTING_DEFAULTS.maxPhotoBytes,
  "wallet.starterCredits": WALLET_DEFAULTS.starterCredits,
  "exchange.requestExpiryDays": EXCHANGE_DEFAULTS.requestExpiryDays,
  "exchange.autoCompleteDays": EXCHANGE_DEFAULTS.autoCompleteDays,
} as const;

export type PlatformConfigKey = keyof typeof PLATFORM_CONFIG_DEFAULTS;

/** The first valuation rule, built from business-defaults.ts. */
export function defaultValuationRule(version = 1): ValuationRuleData {
  return {
    version,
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
}
