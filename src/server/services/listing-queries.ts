import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import { firstName, publicName } from "@/lib/format";
import type { BookCardData } from "@/components/book/book-card";
import type { ValuationSnapshot } from "./listings";
import { userTag } from "./profiles";

export const listingTag = (id: string) => `listing:${id}`;

/** Statuses anyone may see. Paused/removed/hidden/rejected listings are owner-only (or 404). */
const PUBLIC_STATUSES = ["AVAILABLE", "RESERVED", "EXCHANGED"] as const;

const STATUS_BADGE: Record<string, string | null> = {
  AVAILABLE: null,
  RESERVED: "Reserved",
  EXCHANGED: "Found a reader",
  PAUSED: "Paused",
  HIDDEN: "Hidden by Shelfy",
  REJECTED: "Not approved",
  REMOVED: "Removed",
};

/**
 * Public listing detail. Built from explicit selects: no owner email/role/status, no
 * exact location (area centroid only). `ownerId` is returned for authorization checks
 * on the server and must not be rendered.
 */
export async function loadListingDetail(id: string) {
  const l = await db.bookListing.findUnique({
    where: { id },
    select: {
      id: true,
      ownerId: true,
      bookId: true,
      status: true,
      title: true,
      author: true,
      description: true,
      mrpPaise: true,
      edition: true,
      publicationYear: true,
      condition: true,
      creditValue: true,
      valuationSnapshot: true,
      allowsMeetup: true,
      allowsShipping: true,
      publishedAt: true,
      category: { select: { name: true, slug: true } },
      area: {
        select: { id: true, name: true, lat: true, lng: true, city: { select: { name: true } } },
      },
      images: {
        where: { position: { not: null } },
        orderBy: { position: "asc" },
        select: {
          id: true,
          keyLarge: true,
          keyMedium: true,
          keyThumb: true,
          width: true,
          height: true,
          blurDataUrl: true,
        },
      },
      owner: {
        select: {
          name: true,
          status: true,
          profile: {
            select: {
              handle: true,
              avatarKey: true,
              ratingSum: true,
              ratingCount: true,
              completedExchangeCount: true,
            },
          },
        },
      },
    },
  });
  if (!l || !l.owner.profile) return null;
  const snap = l.valuationSnapshot as ValuationSnapshot;
  const p = l.owner.profile;
  return {
    id: l.id,
    ownerId: l.ownerId,
    bookId: l.bookId,
    ownerActive: l.owner.status === "ACTIVE",
    status: l.status,
    title: l.title,
    author: l.author,
    description: l.description,
    mrpPaise: l.mrpPaise,
    edition: l.edition,
    publicationYear: l.publicationYear,
    condition: l.condition,
    creditValue: l.creditValue,
    valuation: { suggested: snap.suggested, min: snap.min, max: snap.max },
    allowsMeetup: l.allowsMeetup,
    allowsShipping: l.allowsShipping,
    publishedAt: l.publishedAt.toISOString(),
    category: l.category,
    area: {
      id: l.area.id,
      name: l.area.name,
      city: l.area.city.name,
      lat: l.area.lat,
      lng: l.area.lng,
    },
    images: l.images.map((i) => ({
      id: i.id,
      large: storage.url(i.keyLarge),
      medium: storage.url(i.keyMedium),
      thumb: storage.url(i.keyThumb),
      width: i.width,
      height: i.height,
      blurDataUrl: i.blurDataUrl,
    })),
    owner: {
      handle: p.handle,
      name: publicName(l.owner.name),
      firstName: firstName(l.owner.name),
      avatarUrl: p.avatarKey ? storage.url(p.avatarKey) : null,
      completedExchanges: p.completedExchangeCount,
      rating: p.ratingCount ? Math.round((p.ratingSum / p.ratingCount) * 10) / 10 : null,
      ratingCount: p.ratingCount,
    },
  };
}
export type ListingDetail = NonNullable<Awaited<ReturnType<typeof loadListingDetail>>>;

export function isPubliclyVisible(l: Pick<ListingDetail, "status" | "ownerActive">) {
  return l.ownerActive && (PUBLIC_STATUSES as readonly string[]).includes(l.status);
}

export async function getListingDetail(id: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(listingTag(id));
  const detail = await loadListingDetail(id);
  if (detail) cacheTag(userTag(detail.ownerId));
  return detail;
}

/** A reader's shelf as cards. `includePrivate` adds paused listings (owner's own view). */
export async function loadShelf(ownerId: string, includePrivate: boolean): Promise<BookCardData[]> {
  const rows = await db.bookListing.findMany({
    where: {
      ownerId,
      status: {
        in: includePrivate
          ? ["AVAILABLE", "RESERVED", "PAUSED", "HIDDEN", "REJECTED"]
          : ["AVAILABLE", "RESERVED"],
      },
    },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: 60,
    select: {
      id: true,
      title: true,
      author: true,
      creditValue: true,
      condition: true,
      status: true,
      allowsMeetup: true,
      area: { select: { name: true, city: { select: { name: true } } } },
      owner: { select: { name: true } },
      images: { where: { position: 0 }, select: { keyThumb: true, blurDataUrl: true }, take: 1 },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    author: r.author,
    coverUrl: r.images[0] ? storage.url(r.images[0].keyThumb) : null,
    blurDataUrl: r.images[0]?.blurDataUrl ?? null,
    creditValue: r.creditValue,
    condition: r.condition,
    area: r.area.name,
    city: r.area.city.name,
    ownerFirstName: firstName(r.owner.name),
    shipsOnly: !r.allowsMeetup,
    badge: includePrivate ? STATUS_BADGE[r.status] : r.status === "RESERVED" ? "Reserved" : null,
  }));
}

export async function getPublicShelf(ownerId: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(userTag(ownerId));
  return loadShelf(ownerId, false);
}

/** Owner-only values for the edit form. Returns null for anyone else. */
export async function loadListingForEdit(actor: { userId: string }, id: string) {
  const l = await db.bookListing.findFirst({
    where: { id, ownerId: actor.userId },
    select: {
      id: true,
      status: true,
      title: true,
      author: true,
      categoryId: true,
      edition: true,
      publicationYear: true,
      condition: true,
      mrpPaise: true,
      creditValue: true,
      valuationSnapshot: true,
      description: true,
      areaId: true,
      area: { select: { cityId: true } },
      allowsMeetup: true,
      allowsShipping: true,
      images: {
        where: { position: { not: null } },
        orderBy: { position: "asc" },
        select: { id: true, keyMedium: true },
      },
    },
  });
  if (!l) return null;
  const snap = l.valuationSnapshot as ValuationSnapshot;
  return {
    id: l.id,
    status: l.status,
    values: {
      title: l.title,
      author: l.author,
      categoryId: l.categoryId,
      edition: l.edition ?? "",
      publicationYear: l.publicationYear ? String(l.publicationYear) : "",
      condition: l.condition,
      mrpRupees: String(l.mrpPaise / 100),
      creditValue: l.creditValue,
      description: l.description,
      cityId: l.area.cityId,
      areaId: l.areaId,
      allowsMeetup: l.allowsMeetup,
      allowsShipping: l.allowsShipping,
      images: l.images.map((i) => ({ id: i.id, url: storage.url(i.keyMedium) })),
    },
    /** The band this listing was valued under, used when price inputs are unchanged. */
    lockedValuation: { ...snap },
  };
}
export type ListingForEdit = NonNullable<Awaited<ReturnType<typeof loadListingForEdit>>>;
