import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import { firstName } from "@/lib/format";
import { PAGE_SIZE, type SearchFilters, type SearchSort } from "@/lib/validation/search";
import type { BookCardData } from "@/components/book/book-card";

export const LISTINGS_TAG = "listings";

export type Viewer = {
  userId: string;
  /** The viewer's neighbourhood centroid, if they've chosen one. */
  origin: { lat: number; lng: number } | null;
  genreIds: string[];
} | null;

type Row = {
  id: string;
  title: string;
  author: string;
  creditValue: number;
  condition: BookCardData["condition"];
  allowsMeetup: boolean;
  area: string;
  city: string;
  ownerName: string;
  keyThumb: string | null;
  blurDataUrl: string | null;
  distanceKm: number | null;
};

/** Words → prefix tsquery ("deep wor" → "deep:* & wor:*"); null when nothing searchable is left. */
export function toPrefixQuery(q: string): string | null {
  const tokens = queryTokens(q);
  return tokens.length ? tokens.map((t) => `${t}:*`).join(" & ") : null;
}

/** Lower-cased, accent-free words of a query (at most 8). */
function queryTokens(q: string) {
  return q
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 8);
}

/** Each word of 3+ letters must loosely match the title or author (typo-tolerant, per word). */
const WORD_MATCH = 0.45;

const distanceSql = (o: { lat: number; lng: number }) => Prisma.sql`
  (2 * 6371 * asin(sqrt(
    power(sin(radians(a."lat" - ${o.lat}) / 2), 2) +
    cos(radians(${o.lat})) * cos(radians(a."lat")) * power(sin(radians(a."lng" - ${o.lng}) / 2), 2)
  )))`;

type QueryOptions = {
  filters: SearchFilters;
  viewer: Viewer;
  limit: number;
  offset?: number;
  /** Rails: only these categories (recommended). */
  categoryIds?: string[];
  /** Rails: order by how many readers wish for the book. */
  popular?: boolean;
  /** Rails: only books an admin has featured, newest feature first. */
  featured?: boolean;
  /** Origin used when the viewer has none but a city is chosen. */
  cityOrigin?: { lat: number; lng: number } | null;
};

/**
 * The one listing query behind search results and every Discover rail.
 * Only AVAILABLE listings from active owners; never the viewer's own books.
 * Pagination is offset-based (opaque cursor), fine at V1 scale.
 */
async function queryListings(o: QueryOptions): Promise<Row[]> {
  const f = o.filters;
  const origin = o.viewer?.origin ?? o.cityOrigin ?? null;
  const q = f.q ?? null;
  const tsq = q ? toPrefixQuery(q) : null;
  const where: Prisma.Sql[] = [
    Prisma.sql`l."status" = 'AVAILABLE'`,
    Prisma.sql`u."status" = 'ACTIVE'`,
  ];

  if (o.viewer) where.push(Prisma.sql`l."ownerId" <> ${o.viewer.userId}`);
  if (q) {
    const text = Prisma.sql`lower(shelfy_unaccent(${q}))`;
    const words = queryTokens(q).filter((t) => t.length >= 3);
    const titleAuthor = Prisma.sql`lower(shelfy_unaccent(l."title" || ' ' || l."author"))`;
    // Fuzzy fallback: the whole phrase is close (uses the trigram index) AND every
    // longer word is close on its own, so one strong word can't drag in unrelated books.
    const everyWord = words.length
      ? Prisma.join(
          words.map((w) => Prisma.sql`word_similarity(${w}, ${titleAuthor}) >= ${WORD_MATCH}`),
          " AND ",
        )
      : Prisma.sql`TRUE`;
    const fts = tsq
      ? Prisma.sql`shelfy_listing_tsv(l."title", l."author", l."description") @@ to_tsquery('simple', ${tsq})`
      : Prisma.sql`FALSE`;
    // Candidates come from each index separately (full-text GIN, two trigram GINs,
    // category name), then the precise rule is applied. A single OR across these
    // stops Postgres using any index: ~1 s vs ~1.5 ms at 100k listings (docs/PERFORMANCE.md).
    where.push(Prisma.sql`l."id" IN (
      ${tsq ? Prisma.sql`SELECT "id" FROM "BookListing" WHERE shelfy_listing_tsv("title", "author", "description") @@ to_tsquery('simple', ${tsq}) UNION` : Prisma.empty}
      SELECT "id" FROM "BookListing" WHERE ${text} <% lower(shelfy_unaccent("title"))
      UNION SELECT "id" FROM "BookListing" WHERE ${text} <% lower(shelfy_unaccent("author"))
      UNION SELECT l2."id" FROM "BookListing" l2 JOIN "BookCategory" c2 ON c2."id" = l2."categoryId"
            WHERE lower(c2."name") = ${q.toLowerCase()}
    )`);
    where.push(Prisma.sql`(
      ${fts} OR
      ((${text} <% lower(shelfy_unaccent(l."title")) OR ${text} <% lower(shelfy_unaccent(l."author"))) AND ${everyWord}) OR
      lower(cat."name") = ${q.toLowerCase()}
    )`);
  }
  if (f.category?.length) where.push(Prisma.sql`cat."slug" = ANY(${f.category})`);
  if (o.categoryIds?.length) where.push(Prisma.sql`l."categoryId" = ANY(${o.categoryIds})`);
  if (f.condition?.length) where.push(Prisma.sql`l."condition"::text = ANY(${f.condition})`);
  if (f.min != null) where.push(Prisma.sql`l."creditValue" >= ${f.min}`);
  if (f.max != null) where.push(Prisma.sql`l."creditValue" <= ${f.max}`);
  if (f.city) where.push(Prisma.sql`c."id" = ${f.city}`);
  if (f.method === "meetup") where.push(Prisma.sql`l."allowsMeetup"`);
  if (f.method === "shipping") where.push(Prisma.sql`l."allowsShipping"`);
  if (f.within)
    where.push(Prisma.sql`l."publishedAt" > now() - make_interval(days => ${f.within})`);
  if (f.distance && origin) where.push(Prisma.sql`${distanceSql(origin)} <= ${f.distance}`);

  // Popular = how many readers wish for the book. Counted once per book (not per
  // listing): ~1.3 s → ~0.1 s at 100k listings.
  const popularJoin = o.popular
    ? Prisma.sql`JOIN (
        SELECT b2."id" AS "bookId", count(*) AS "wishes"
        FROM "WishlistItem" w
        JOIN "Book" b2 ON b2."titleKey" = w."titleKey" AND (w."authorKey" = '' OR w."authorKey" = b2."authorKey")
        GROUP BY b2."id"
      ) wc ON wc."bookId" = l."bookId"`
    : Prisma.empty;
  if (o.featured) where.push(Prisma.sql`l."featuredAt" IS NOT NULL`);

  const sort: SearchSort = f.sort ?? (q ? "relevance" : "recent");
  const relevance = q
    ? Prisma.sql`(
        ${tsq ? Prisma.sql`ts_rank(shelfy_listing_tsv(l."title", l."author", l."description"), to_tsquery('simple', ${tsq})) * 2 +` : Prisma.empty}
        greatest(
          word_similarity(lower(shelfy_unaccent(${q})), lower(shelfy_unaccent(l."title"))),
          word_similarity(lower(shelfy_unaccent(${q})), lower(shelfy_unaccent(l."author")))
        )
      )`
    : Prisma.sql`0`;
  const order = o.featured
    ? Prisma.sql`l."featuredAt" DESC`
    : o.popular
      ? Prisma.sql`wc."wishes" DESC, l."publishedAt" DESC`
      : sort === "credits_asc"
        ? Prisma.sql`l."creditValue" ASC, l."publishedAt" DESC`
        : sort === "credits_desc"
          ? Prisma.sql`l."creditValue" DESC, l."publishedAt" DESC`
          : sort === "nearest" && origin
            ? Prisma.sql`${distanceSql(origin)} ASC, l."publishedAt" DESC`
            : sort === "relevance" && q
              ? Prisma.sql`${relevance} DESC, l."publishedAt" DESC`
              : Prisma.sql`l."publishedAt" DESC`;

  return db.$queryRaw<Row[]>`
    SELECT l."id", l."title", l."author", l."creditValue", l."condition", l."allowsMeetup",
           a."name" AS "area", c."name" AS "city", u."name" AS "ownerName",
           img."keyThumb", img."blurDataUrl",
           ${origin ? distanceSql(origin) : Prisma.sql`NULL::float8`} AS "distanceKm"
    FROM "BookListing" l
    JOIN "Book" b ON b."id" = l."bookId"
    JOIN "Area" a ON a."id" = l."areaId"
    JOIN "City" c ON c."id" = a."cityId"
    JOIN "User" u ON u."id" = l."ownerId"
    JOIN "BookCategory" cat ON cat."id" = l."categoryId"
    LEFT JOIN "BookImage" img ON img."listingId" = l."id" AND img."position" = 0
    ${popularJoin}
    WHERE ${Prisma.join(where, " AND ")}
    ORDER BY ${order}, l."id"
    LIMIT ${o.limit} OFFSET ${o.offset ?? 0}`;
}

function toCard(r: Row): BookCardData {
  return {
    id: r.id,
    title: r.title,
    author: r.author,
    coverUrl: r.keyThumb ? storage.url(r.keyThumb) : null,
    blurDataUrl: r.blurDataUrl,
    creditValue: r.creditValue,
    condition: r.condition,
    area: r.area,
    city: r.city,
    distanceKm: r.distanceKm,
    ownerFirstName: firstName(r.ownerName),
    shipsOnly: !r.allowsMeetup,
  };
}

const encodeCursor = (offset: number) => Buffer.from(`o:${offset}`).toString("base64url");
function decodeCursor(cursor: string | null | undefined) {
  if (!cursor) return 0;
  const m = /^o:(\d{1,6})$/.exec(Buffer.from(cursor, "base64url").toString());
  return m ? Number(m[1]) : 0;
}

async function cityOrigin(cityId: string | undefined) {
  if (!cityId) return null;
  return db.city.findUnique({ where: { id: cityId }, select: { lat: true, lng: true } });
}

/** Search results page. Fetches one extra row to know whether there's a next page. */
export async function searchListings(
  filters: SearchFilters,
  viewer: Viewer,
  cursor?: string | null,
) {
  const offset = decodeCursor(cursor);
  const rows = await queryListings({
    filters,
    viewer,
    limit: PAGE_SIZE + 1,
    offset,
    cityOrigin: await cityOrigin(filters.city),
  });
  return {
    items: rows.slice(0, PAGE_SIZE).map(toCard),
    nextCursor: rows.length > PAGE_SIZE ? encodeCursor(offset + PAGE_SIZE) : null,
  };
}

// ─── Discover rails ─────────────────────────────────────────────────────────

const RAIL_SIZE = 12;

/** Viewer-independent rails, cached and refreshed whenever a listing changes. */
export async function getPublicRails() {
  "use cache";
  cacheLife("minutes");
  cacheTag(LISTINGS_TAG);
  const [featured, recent, popular] = await Promise.all([
    queryListings({ filters: {}, viewer: null, limit: RAIL_SIZE, featured: true }),
    queryListings({ filters: {}, viewer: null, limit: RAIL_SIZE }),
    queryListings({ filters: {}, viewer: null, limit: RAIL_SIZE, popular: true }),
  ]);
  return {
    featured: featured.map(toCard),
    recent: recent.map(toCard),
    popular: popular.map(toCard),
  };
}

/** Rails that depend on who's looking. Not cached (request-time, behind Suspense). */
export async function getPersonalRails(viewer: NonNullable<Viewer>) {
  const [nearby, recommended] = await Promise.all([
    viewer.origin
      ? queryListings({ filters: { distance: 10, sort: "nearest" }, viewer, limit: RAIL_SIZE })
      : Promise.resolve([]),
    viewer.genreIds.length
      ? queryListings({ filters: {}, viewer, limit: RAIL_SIZE, categoryIds: viewer.genreIds })
      : Promise.resolve([]),
  ]);
  return { nearby: nearby.map(toCard), recommended: recommended.map(toCard) };
}

/** The newest few listings for the landing page (cached; empty until the community lists books). */
export async function getLandingShelf(count: number) {
  "use cache";
  cacheLife("minutes");
  cacheTag(LISTINGS_TAG);
  return (await queryListings({ filters: {}, viewer: null, limit: count })).map(toCard);
}

/** Who's looking: neighbourhood centroid and favourite genres for distance and recommendations. */
export async function loadViewer(userId: string): Promise<NonNullable<Viewer>> {
  const profile = await db.userProfile.findUnique({
    where: { userId },
    select: {
      area: { select: { lat: true, lng: true } },
      user: { select: { genres: { select: { categoryId: true } } } },
    },
  });
  return {
    userId,
    origin: profile?.area ?? null,
    genreIds: profile?.user.genres.map((g) => g.categoryId) ?? [],
  };
}

/** Typeahead over canonical books (titles and authors), for search and wishlist entry. */
export async function suggestBooks(q: string, limit = 6) {
  const text = q.trim().slice(0, 80);
  if (text.length < 2) return [];
  return db.$queryRaw<{ id: string; title: string; author: string; available: number }[]>`
    SELECT b."id", b."title", b."author",
      (SELECT count(*)::int FROM "BookListing" l WHERE l."bookId" = b."id" AND l."status" = 'AVAILABLE') AS "available"
    FROM "Book" b
    WHERE lower(shelfy_unaccent(${text})) <% lower(shelfy_unaccent(b."title"))
       OR lower(shelfy_unaccent(${text})) <% lower(shelfy_unaccent(b."author"))
    ORDER BY greatest(
      word_similarity(lower(shelfy_unaccent(${text})), lower(shelfy_unaccent(b."title"))),
      word_similarity(lower(shelfy_unaccent(${text})), lower(shelfy_unaccent(b."author")))
    ) DESC, b."title"
    LIMIT ${limit}`;
}
