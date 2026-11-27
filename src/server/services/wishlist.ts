import "server-only";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import { authorKey, tidy, titleKey } from "@/server/domain/normalize";
import type { AddWishInput } from "@/lib/validation/wishlist";
import { ServiceError } from "./errors";
import { onWishAdded } from "./matching";

type ActorRef = { userId: string };
export const WISHLIST_MAX = 200;
export const wishlistTag = (userId: string) => `wishlist:${userId}`;

/** Adds a wish. Idempotent: wishing for the same book again returns the existing item. */
export async function addWish(actor: ActorRef, input: AddWishInput) {
  let title: string;
  let author: string;
  let bookId: string | null = null;
  if ("bookId" in input) {
    const book = await db.book.findUnique({
      where: { id: input.bookId },
      select: { id: true, title: true, author: true },
    });
    if (!book) throw new ServiceError("NOT_FOUND", "We couldn’t find that book.");
    ({ title, author } = book);
    bookId = book.id;
  } else {
    title = tidy(input.title);
    author = tidy(input.author);
  }
  const keys = { titleKey: titleKey(title), authorKey: author ? authorKey(author) : "" };
  if (!keys.titleKey)
    throw new ServiceError("VALIDATION", "Which book are you looking for?", {
      title: "Which book are you looking for?",
    });

  const existing = await db.wishlistItem.findUnique({
    where: { userId_titleKey_authorKey: { userId: actor.userId, ...keys } },
    select: { id: true },
  });
  if (existing) return { id: existing.id, created: false };

  if ((await db.wishlistItem.count({ where: { userId: actor.userId } })) >= WISHLIST_MAX)
    throw new ServiceError("VALIDATION", `Your wishlist holds up to ${WISHLIST_MAX} books.`);

  const item = await db.wishlistItem.upsert({
    where: { userId_titleKey_authorKey: { userId: actor.userId, ...keys } },
    create: { userId: actor.userId, bookId, title, author: author || null, ...keys },
    update: {},
    select: { id: true },
  });
  await onWishAdded(actor.userId, item.id);
  return { id: item.id, created: true };
}

export async function removeWish(actor: ActorRef, id: string) {
  await db.wishlistItem.deleteMany({ where: { id, userId: actor.userId } });
}

/** Removes the wish that matches a given book (the toggle on book pages). */
export async function removeWishForBook(actor: ActorRef, bookId: string) {
  const book = await db.book.findUnique({
    where: { id: bookId },
    select: { titleKey: true, authorKey: true },
  });
  if (!book) return;
  await db.wishlistItem.deleteMany({
    where: {
      userId: actor.userId,
      titleKey: book.titleKey,
      authorKey: { in: ["", book.authorKey] },
    },
  });
}

export async function isBookWished(userId: string, bookId: string) {
  const book = await db.book.findUnique({
    where: { id: bookId },
    select: { titleKey: true, authorKey: true },
  });
  if (!book) return false;
  const n = await db.wishlistItem.count({
    where: { userId, titleKey: book.titleKey, authorKey: { in: ["", book.authorKey] } },
  });
  return n > 0;
}

/** Wishlist with live availability: how many copies others have listed, and the cheapest. */
export async function listWishlist(userId: string) {
  const items = await db.wishlistItem.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      author: true,
      titleKey: true,
      authorKey: true,
      createdAt: true,
    },
  });
  if (!items.length) return [];
  const available = await db.$queryRaw<
    {
      wishId: string;
      count: number;
      listingId: string;
      creditValue: number;
      keyThumb: string | null;
    }[]
  >`
    SELECT DISTINCT ON (w."id") w."id" AS "wishId",
      count(*) OVER (PARTITION BY w."id")::int AS "count",
      l."id" AS "listingId", l."creditValue", img."keyThumb"
    FROM "WishlistItem" w
    JOIN "Book" b ON b."titleKey" = w."titleKey" AND (w."authorKey" = '' OR w."authorKey" = b."authorKey")
    JOIN "BookListing" l ON l."bookId" = b."id" AND l."status" = 'AVAILABLE' AND l."ownerId" <> w."userId"
    JOIN "User" u ON u."id" = l."ownerId" AND u."status" = 'ACTIVE'
    LEFT JOIN "BookImage" img ON img."listingId" = l."id" AND img."position" = 0
    WHERE w."userId" = ${userId}
    ORDER BY w."id", l."creditValue" ASC, l."publishedAt" DESC`;
  const byWish = new Map(available.map((a) => [a.wishId, a]));
  return items.map((i) => {
    const a = byWish.get(i.id);
    return {
      id: i.id,
      title: i.title,
      author: i.author,
      availableCount: a?.count ?? 0,
      cheapest: a
        ? {
            listingId: a.listingId,
            creditValue: a.creditValue,
            coverUrl: a.keyThumb ? storage.url(a.keyThumb) : null,
          }
        : null,
    };
  });
}
export type WishlistEntry = Awaited<ReturnType<typeof listWishlist>>[number];
