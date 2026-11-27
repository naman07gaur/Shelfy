import { z } from "zod";
import { idSchema } from "./common";
import { CONDITION_KEYS } from "@/server/domain/valuation";

export const SORTS = ["relevance", "recent", "credits_asc", "credits_desc", "nearest"] as const;
export type SearchSort = (typeof SORTS)[number];
export const PAGE_SIZE = 24;
export const DISTANCE_OPTIONS_KM = [2, 5, 10, 25] as const;
export const LISTED_WITHIN_DAYS = [1, 7, 30] as const;

const csv = z
  .string()
  .max(1000)
  .transform((s) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  );

const optInt = (max: number) =>
  z
    .union([z.literal(""), z.coerce.number().int().min(0).max(max)])
    .optional()
    .transform((v) => (v === "" || v === undefined ? undefined : v));

const oneOf = (allowed: readonly number[]) =>
  z.coerce
    .number()
    .refine((v) => allowed.includes(v))
    .optional()
    .catch(undefined);

/**
 * Discover filters. Parsed from URL search params, so every field is optional and
 * anything malformed is dropped rather than erroring.
 */
export const searchParamsSchema = z.object({
  // Long or odd queries are trimmed, never rejected: a URL can't break Discover.
  q: z
    .string()
    .optional()
    .transform(
      (v) =>
        v
          ?.slice(0, 500)
          .replace(/[\u0000-\u001f\u007f]/g, " ")
          .trim()
          .slice(0, 120) || undefined,
    )
    .catch(undefined),
  category: csv.optional().catch(undefined),
  condition: csv
    .pipe(z.array(z.enum(CONDITION_KEYS)))
    .optional()
    .catch(undefined),
  min: optInt(1_000_000).catch(undefined),
  max: optInt(1_000_000).catch(undefined),
  city: idSchema.optional().catch(undefined),
  distance: oneOf(DISTANCE_OPTIONS_KM),
  method: z.enum(["meetup", "shipping"]).optional().catch(undefined),
  within: oneOf(LISTED_WITHIN_DAYS),
  sort: z.enum(SORTS).optional().catch(undefined),
});

export type SearchFilters = Partial<z.output<typeof searchParamsSchema>>;

export function parseSearchParams(
  params: Record<string, string | string[] | undefined>,
): SearchFilters {
  const flat = Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );
  const parsed = searchParamsSchema.safeParse(flat);
  return parsed.success ? parsed.data : {};
}

/** True when anything narrows the results (so Discover shows results instead of rails). */
export function hasActiveFilters(f: SearchFilters) {
  return Boolean(
    f.q ||
    f.category?.length ||
    f.condition?.length ||
    f.min != null ||
    f.max != null ||
    f.city ||
    f.distance ||
    f.method ||
    f.within,
  );
}

/** Filters → URL query string (stable key order, empty values dropped). */
export function toQueryString(f: SearchFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.category?.length) p.set("category", f.category.join(","));
  if (f.condition?.length) p.set("condition", f.condition.join(","));
  if (f.min != null) p.set("min", String(f.min));
  if (f.max != null) p.set("max", String(f.max));
  if (f.city) p.set("city", f.city);
  if (f.distance) p.set("distance", String(f.distance));
  if (f.method) p.set("method", f.method);
  if (f.within) p.set("within", String(f.within));
  if (f.sort) p.set("sort", f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}
