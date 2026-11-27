import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/infra/db";
import { PLATFORM_CONFIG_DEFAULTS, type PlatformConfigKey } from "@/config/platform-config";
import type { ConditionKey, ValuationRuleData } from "@/server/domain/valuation";
import { ServiceError } from "./errors";

export type PlatformConfig = { [K in PlatformConfigKey]: number };

/** Reads every config key from the database, falling back to the seeded defaults. */
export async function loadPlatformConfig(): Promise<PlatformConfig> {
  const rows = await db.platformConfig.findMany();
  const out = { ...PLATFORM_CONFIG_DEFAULTS } as PlatformConfig;
  for (const row of rows) {
    if (row.key in out && typeof row.value === "number")
      out[row.key as PlatformConfigKey] = row.value;
  }
  return out;
}

export async function getPlatformConfig() {
  "use cache";
  cacheLife("minutes");
  cacheTag("config");
  return loadPlatformConfig();
}

function toRuleData(r: {
  version: number;
  baseFactorPct: number;
  conditionFactorsPct: unknown;
  adjustPercent: number;
  roundTo: number;
  minValue: number;
  mrpMinPaise: number;
  mrpMaxPaise: number;
}): ValuationRuleData {
  return { ...r, conditionFactorsPct: r.conditionFactorsPct as Record<ConditionKey, number> };
}

const ruleSelect = {
  version: true,
  baseFactorPct: true,
  conditionFactorsPct: true,
  adjustPercent: true,
  roundTo: true,
  minValue: true,
  mrpMinPaise: true,
  mrpMaxPaise: true,
} as const;

export async function loadActiveValuationRule(): Promise<ValuationRuleData> {
  const rule = await db.valuationRule.findFirst({ where: { isActive: true }, select: ruleSelect });
  if (!rule) throw new ServiceError("INTERNAL", "No active valuation rule. Run `pnpm db:seed`.");
  return toRuleData(rule);
}

export async function loadValuationRule(version: number): Promise<ValuationRuleData> {
  return toRuleData(
    await db.valuationRule.findUniqueOrThrow({ where: { version }, select: ruleSelect }),
  );
}

export async function getActiveValuationRule() {
  "use cache";
  cacheLife("minutes");
  cacheTag("valuation-rule");
  return loadActiveValuationRule();
}

/** Category modifiers as integer percentages (null in the DB = 100). */
export async function loadCategoryFactors(): Promise<Record<string, number>> {
  const cats = await db.bookCategory.findMany({ select: { id: true, valuationFactor: true } });
  return Object.fromEntries(
    cats.map((c) => [
      c.id,
      c.valuationFactor == null ? 100 : Math.round(Number(c.valuationFactor) * 100),
    ]),
  );
}

export async function getCategoryFactors() {
  "use cache";
  cacheLife("hours");
  cacheTag("categories");
  return loadCategoryFactors();
}
