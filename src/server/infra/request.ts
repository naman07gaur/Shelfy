import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";

/**
 * Best-effort client IP for rate limiting. Behind Vercel or another proxy the platform
 * sets x-forwarded-for / x-real-ip; locally it falls back to "local".
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || "local";
}

/** Rate-limit keys never store raw emails or IPs. */
export function rateKey(scope: string, value: string) {
  return `${scope}:${createHash("sha256").update(value.toLowerCase()).digest("base64url").slice(0, 22)}`;
}
