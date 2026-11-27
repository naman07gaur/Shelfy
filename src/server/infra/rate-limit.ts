import "server-only";
import { env } from "@/config/env";
import type { RateRule } from "@/config/security";
import { db } from "./db";

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/**
 * Fixed-window counter in Postgres (RateLimitBucket). One atomic upsert per check,
 * so concurrent requests can't slip past the limit. Old windows are pruned lazily.
 */
export async function checkRateLimit(key: string, rule: RateRule): Promise<RateLimitResult> {
  if (env.RATE_LIMIT_DISABLED) return { ok: true };

  const windowMs = rule.windowSeconds * 1000;
  const now = Date.now();
  const windowStart = new Date(Math.floor(now / windowMs) * windowMs);

  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitBucket" ("key", "windowStart", "count")
    VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimitBucket"."count" + 1
    RETURNING "count"`;

  // Opportunistic cleanup (~1% of calls) of windows older than a day.
  if (Math.random() < 0.01) {
    void db.rateLimitBucket
      .deleteMany({ where: { windowStart: { lt: new Date(now - 86_400_000) } } })
      .catch(() => {});
  }

  if ((rows[0]?.count ?? 0) <= rule.max) return { ok: true };
  return {
    ok: false,
    retryAfterSeconds: Math.max(1, Math.ceil((windowStart.getTime() + windowMs - now) / 1000)),
  };
}

/** Checks several limits; the first one exceeded wins. */
export async function checkRateLimits(
  checks: { key: string; rule: RateRule }[],
): Promise<RateLimitResult> {
  for (const c of checks) {
    const result = await checkRateLimit(c.key, c.rule);
    if (!result.ok) return result;
  }
  return { ok: true };
}

export function retryMessage(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1
    ? "Too many attempts. Try again in a minute."
    : `Too many attempts. Try again in ${minutes} minutes.`;
}
