import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import { firstName } from "@/lib/format";
import { notify, type NewNotification } from "./notifications";
import { logError } from "@/server/infra/logger";

/**
 * Matching engine (brief §9): plain SQL over normalized keys, no ML.
 * A wish matches a book when the title keys are equal and either the wish has no
 * author or the author keys are equal. Only AVAILABLE listings from active owners count.
 * Notifications are de-duplicated by key, so re-running any of this is safe.
 */
const wishMatchesBook = (w: string, b: string) =>
  Prisma.raw(
    `${w}."titleKey" = ${b}."titleKey" AND (${w}."authorKey" = '' OR ${w}."authorKey" = ${b}."authorKey")`,
  );

/** After a listing becomes available (created, edited or resumed). Best effort: never throws. */
export async function onListingAvailable(listingId: string) {
  try {
    const listing = await db.bookListing.findUnique({
      where: { id: listingId },
      select: {
        id: true,
        ownerId: true,
        status: true,
        bookId: true,
        title: true,
        area: { select: { name: true, city: { select: { name: true } } } },
      },
    });
    if (!listing || listing.status !== "AVAILABLE") return;

    // 1. Wishlist matches → tell everyone who wants this book.
    const wishes = await db.$queryRaw<{ id: string; userId: string }[]>`
      SELECT w."id", w."userId" FROM "WishlistItem" w JOIN "Book" b ON b."id" = ${listing.bookId}
      WHERE ${wishMatchesBook("w", "b")} AND w."userId" <> ${listing.ownerId}`;
    await db.wishlistItem.updateMany({
      where: { id: { in: wishes.map((w) => w.id) }, bookId: null },
      data: { bookId: listing.bookId },
    });
    await notify(
      wishes.map((w) => ({
        userId: w.userId,
        type: "WISHLIST_MATCH" as const,
        title: "A book on your wishlist just arrived",
        body: `${listing.title} is now on a shelf in ${listing.area.name}, ${listing.area.city.name}.`,
        href: `/books/${listing.id}`,
        dedupeKey: `wish:${w.id}:listing:${listing.id}`,
      })),
    );

    // 2. Direct matches for the owner.
    await findDirectMatchesFor(listing.ownerId);
  } catch (e) {
    logError(e, "matching failed for listing", { id: listingId });
  }
}

/** After a reader adds a wish: link it to a known book and look for swaps. Best effort. */
export async function onWishAdded(userId: string, wishId: string) {
  try {
    await db.$executeRaw`
      UPDATE "WishlistItem" w SET "bookId" = b."id"
      FROM "Book" b
      WHERE w."id" = ${wishId} AND w."bookId" IS NULL AND ${wishMatchesBook("w", "b")}
        AND b."id" = (SELECT b2."id" FROM "Book" b2 WHERE ${wishMatchesBook("w", "b2")} LIMIT 1)`;
    await findDirectMatchesFor(userId);
  } catch (e) {
    logError(e, "matching failed for wish", { id: wishId });
  }
}

/**
 * Pairs (my available book X, their available book Y) where they want X and I want Y.
 * New pairs are stored once (canonical order) and both readers are notified once.
 */
export async function findDirectMatchesFor(userId: string) {
  const pairs = await db.$queryRaw<
    { mine: string; mineTitle: string; theirs: string; theirsTitle: string; other: string }[]
  >`
    SELECT m."id" AS "mine", m."title" AS "mineTitle", t."id" AS "theirs", t."title" AS "theirsTitle",
           t."ownerId" AS "other"
    FROM "BookListing" m
    JOIN "Book" mb ON mb."id" = m."bookId"
    JOIN "BookListing" t ON t."ownerId" <> m."ownerId" AND t."status" = 'AVAILABLE'
    JOIN "Book" tb ON tb."id" = t."bookId"
    JOIN "User" tu ON tu."id" = t."ownerId" AND tu."status" = 'ACTIVE'
    WHERE m."ownerId" = ${userId} AND m."status" = 'AVAILABLE'
      AND EXISTS (SELECT 1 FROM "WishlistItem" w WHERE w."userId" = t."ownerId" AND ${wishMatchesBook("w", "mb")})
      AND EXISTS (SELECT 1 FROM "WishlistItem" w WHERE w."userId" = ${userId} AND ${wishMatchesBook("w", "tb")})
    LIMIT 200`;

  const notifications: NewNotification[] = [];
  for (const p of pairs) {
    const meFirst = userId < p.other;
    const row = {
      userAId: meFirst ? userId : p.other,
      listingAId: meFirst ? p.mine : p.theirs,
      userBId: meFirst ? p.other : userId,
      listingBId: meFirst ? p.theirs : p.mine,
    };
    const created = await db.$queryRaw<{ id: string }[]>`
      INSERT INTO "DirectMatch" ("id", "userAId", "listingAId", "userBId", "listingBId")
      VALUES (${`dm_${crypto.randomUUID().replace(/-/g, "")}`}, ${row.userAId}, ${row.listingAId}, ${row.userBId}, ${row.listingBId})
      ON CONFLICT ("listingAId", "listingBId") DO NOTHING
      RETURNING "id"`;
    if (!created[0]) continue;
    const id = created[0].id;
    notifications.push(
      {
        userId,
        type: "DIRECT_MATCH",
        title: "Looks like you’ve found a match!",
        body: `Someone has ${p.theirsTitle} and wants your ${p.mineTitle}.`,
        href: "/matches",
        dedupeKey: `match:${id}`,
      },
      {
        userId: p.other,
        type: "DIRECT_MATCH",
        title: "Looks like you’ve found a match!",
        body: `Someone has ${p.mineTitle} and wants your ${p.theirsTitle}.`,
        href: "/matches",
        dedupeKey: `match:${id}`,
      },
    );
  }
  await notify(notifications);
  return notifications.length / 2;
}

const listingCard = {
  id: true,
  title: true,
  author: true,
  creditValue: true,
  condition: true,
  status: true,
  ownerId: true,
  area: { select: { name: true, city: { select: { name: true } } } },
  owner: { select: { name: true, status: true, profile: { select: { handle: true } } } },
  images: { where: { position: 0 }, select: { keyThumb: true, blurDataUrl: true }, take: 1 },
} satisfies Prisma.BookListingSelect;

type CardRow = Prisma.BookListingGetPayload<{ select: typeof listingCard }>;

function card(l: CardRow) {
  return {
    id: l.id,
    title: l.title,
    author: l.author,
    creditValue: l.creditValue,
    condition: l.condition,
    area: l.area.name,
    city: l.area.city.name,
    coverUrl: l.images[0] ? storage.url(l.images[0].keyThumb) : null,
    blurDataUrl: l.images[0]?.blurDataUrl ?? null,
    ownerFirstName: firstName(l.owner.name),
  };
}

/**
 * Current, valid matches for a reader: not dismissed by them, both books still
 * available, both owners active, and both wishes still in place.
 */
export async function listDirectMatches(userId: string) {
  const rows = await db.directMatch.findMany({
    where: {
      OR: [
        { userAId: userId, dismissedByA: false },
        { userBId: userId, dismissedByB: false },
      ],
      listingA: { status: "AVAILABLE", owner: { status: "ACTIVE" } },
      listingB: { status: "AVAILABLE", owner: { status: "ACTIVE" } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      userAId: true,
      createdAt: true,
      listingA: { select: listingCard },
      listingB: { select: listingCard },
    },
  });

  const stillWanted = await db.$queryRaw<{ id: string }[]>`
    SELECT dm."id" FROM "DirectMatch" dm
    JOIN "BookListing" la ON la."id" = dm."listingAId" JOIN "Book" ba ON ba."id" = la."bookId"
    JOIN "BookListing" lb ON lb."id" = dm."listingBId" JOIN "Book" bb ON bb."id" = lb."bookId"
    WHERE dm."id" = ANY(${rows.map((r) => r.id)})
      AND EXISTS (SELECT 1 FROM "WishlistItem" w WHERE w."userId" = dm."userBId" AND ${wishMatchesBook("w", "ba")})
      AND EXISTS (SELECT 1 FROM "WishlistItem" w WHERE w."userId" = dm."userAId" AND ${wishMatchesBook("w", "bb")})`;
  const valid = new Set(stillWanted.map((r) => r.id));

  return rows
    .filter((r) => valid.has(r.id))
    .map((r) => {
      const iAmA = r.userAId === userId;
      const mine = iAmA ? r.listingA : r.listingB;
      const theirs = iAmA ? r.listingB : r.listingA;
      return {
        id: r.id,
        mine: card(mine),
        theirs: card(theirs),
        other: {
          firstName: firstName(theirs.owner.name),
          handle: theirs.owner.profile?.handle ?? null,
        },
        valueDifference: theirs.creditValue - mine.creditValue,
      };
    });
}
export type DirectMatchView = Awaited<ReturnType<typeof listDirectMatches>>[number];

export async function dismissDirectMatch(userId: string, matchId: string) {
  await db.$transaction([
    db.directMatch.updateMany({
      where: { id: matchId, userAId: userId },
      data: { dismissedByA: true },
    }),
    db.directMatch.updateMany({
      where: { id: matchId, userBId: userId },
      data: { dismissedByB: true },
    }),
  ]);
}

/** For a book page: the viewer's valid match involving this listing, if any. */
export async function matchForListing(userId: string, listingId: string) {
  const matches = await listDirectMatches(userId);
  return matches.find((m) => m.theirs.id === listingId) ?? null;
}
