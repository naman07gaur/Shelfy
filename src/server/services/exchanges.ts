import "server-only";
import { randomInt } from "node:crypto";
import type { ExchangeStatus as DbStatus, Prisma } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import {
  transition,
  type ActorRole,
  type ExchangeEvent,
  type ExchangeStatus,
  type TransitionContext,
} from "@/server/domain/exchange-machine";
import { firstName } from "@/lib/format";
import { loadPlatformConfig } from "./config";
import { isUniqueViolation, ServiceError } from "./errors";
import { notify, type NewNotification } from "./notifications";
import { refund, release, reserve, settle } from "./wallet";
import { audit, requireAdmin } from "./admin/core";
import { systemMessage } from "./messaging";
import type { MeetupPlanInput } from "@/lib/validation/messaging";

/**
 * Exchanges — docs/PRODUCT_SPEC.md §7, docs/TECHNICAL_ARCHITECTURE.md §4.
 * Every mutation: load → ask the state machine → apply all side effects in ONE
 * transaction, guarded by conditional updates (`WHERE status = from AND version = v`,
 * `WHERE listing.status = 'AVAILABLE'`). A lost race rolls everything back and
 * returns INVALID_STATE / LISTING_UNAVAILABLE; credits use idempotent ledger keys.
 */

type Tx = Prisma.TransactionClient;
type ActorRef = { userId: string };
const DAY = 86_400_000;

const REF_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const newRef = () =>
  `SHX-${Array.from({ length: 5 }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join("")}`;

const key = (exchangeId: string, step: "reserve" | "release" | "spend" | "earn" | "refund") =>
  `exchange:${exchangeId}:${step}`;

/**
 * Runs `fn` in a transaction, retrying it from scratch if Postgres aborts it for a
 * deadlock or write conflict (Prisma P2034). Safe because `fn` re-reads all state.
 */
async function txn<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(fn);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== "P2034" || attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 15 * (attempt + 1) + Math.random() * 20));
    }
  }
}

/**
 * Locks the exchange's book(s) before anything else, always in id order. Every action
 * takes locks books-first, so concurrent actions queue instead of deadlocking.
 */
async function lockBooks(tx: Tx, ids: string[]) {
  const sorted = [...new Set(ids)].sort();
  await tx.$queryRaw`SELECT "id" FROM "BookListing" WHERE "id" = ANY(${sorted}) ORDER BY "id" FOR UPDATE`;
}

/** Loads an exchange with its books locked (books first, then a fresh read). */
async function loadLocked(tx: Tx, id: string) {
  const ex = await load(tx, id);
  await lockBooks(tx, heldListingIds(ex));
  return load(tx, id); // re-read: another action may have committed while we waited
}

// ─── Loading & roles ─────────────────────────────────────────────────────────

const exchangeSelect = {
  id: true,
  publicRef: true,
  type: true,
  status: true,
  version: true,
  creditAmount: true,
  method: true,
  initiatorId: true,
  listingId: true,
  offeredListingId: true,
  firstConfirmedAt: true,
  listing: { select: { id: true, title: true, ownerId: true } },
  offeredListing: { select: { id: true, title: true, ownerId: true } },
  participants: { select: { userId: true, role: true, confirmedAt: true } },
} satisfies Prisma.ExchangeSelect;

type LoadedExchange = Prisma.ExchangeGetPayload<{ select: typeof exchangeSelect }>;

async function load(tx: Tx, id: string): Promise<LoadedExchange> {
  const ex = await tx.exchange.findUnique({ where: { id }, select: exchangeSelect });
  if (!ex) throw new ServiceError("NOT_FOUND", "Exchange not found.");
  return ex;
}

function roleOf(ex: LoadedExchange, userId: string): ActorRole | null {
  if (ex.initiatorId === userId) return "initiator";
  if (ex.participants.some((p) => p.userId === userId)) return "counterparty";
  return null;
}

const counterpartyId = (ex: LoadedExchange) =>
  ex.participants.find((p) => p.userId !== ex.initiatorId)!.userId;

/** Books held by this exchange: the requested one, plus the offered one for swaps. */
const heldListingIds = (ex: LoadedExchange) => [
  ex.listingId,
  ...(ex.offeredListingId ? [ex.offeredListingId] : []),
];

const bookTitle = (ex: LoadedExchange) =>
  ex.type === "DIRECT" ? `${ex.offeredListing!.title} ⇄ ${ex.listing.title}` : ex.listing.title;

function decide(
  ex: LoadedExchange,
  event: ExchangeEvent,
  role: ActorRole,
  ctx?: TransitionContext,
): ExchangeStatus {
  const r = transition(ex.type, ex.status as ExchangeStatus, event, role, ctx);
  if (r.ok) return r.to;
  if (r.reason === "FORBIDDEN")
    throw new ServiceError("FORBIDDEN", "You can’t do that on this exchange.");
  if (r.reason === "ALREADY_CONFIRMED")
    throw new ServiceError("INVALID_STATE", "You’ve already confirmed this handover.");
  throw new ServiceError(
    "INVALID_STATE",
    "This exchange has moved on. Refresh to see where it stands.",
  );
}

/** Conditional status change: loses cleanly to any concurrent change. */
async function advance(
  tx: Tx,
  ex: LoadedExchange,
  to: ExchangeStatus,
  data: Prisma.ExchangeUpdateManyMutationInput = {},
) {
  const { count } = await tx.exchange.updateMany({
    where: { id: ex.id, status: ex.status, version: ex.version },
    data: { ...data, status: to as DbStatus, version: { increment: 1 } },
  });
  if (count !== 1)
    throw new ServiceError(
      "INVALID_STATE",
      "This exchange has moved on. Refresh to see where it stands.",
    );
}

const event = (tx: Tx, exchangeId: string, type: string, actorId: string | null, note?: string) =>
  tx.exchangeEvent.create({ data: { exchangeId, type, actorId, note } });

const nameOf = async (tx: Tx, userId: string) =>
  firstName(
    (await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } })).name,
  );

async function requireActive(userId: string) {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { status: true, emailVerified: true },
  });
  if (!u) throw new ServiceError("UNAUTHENTICATED", "Log in to continue.");
  if (u.status !== "ACTIVE") throw new ServiceError("SUSPENDED", "This account is suspended.");
  if (!u.emailVerified) throw new ServiceError("EMAIL_UNVERIFIED", "Confirm your email first.");
}

type LockedListing = {
  id: string;
  ownerId: string;
  status: string;
  title: string;
  creditValue: number;
  allowsMeetup: boolean;
  allowsShipping: boolean;
};

/** Row-locks a listing for the rest of the transaction (serializes requests against accepts). */
async function lockListing(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<LockedListing[]>`
    SELECT l."id", l."ownerId", l."status"::text AS "status", l."title", l."creditValue", l."allowsMeetup", l."allowsShipping"
    FROM "BookListing" l JOIN "User" u ON u."id" = l."ownerId"
    WHERE l."id" = ${id} AND u."status" = 'ACTIVE'
    FOR UPDATE OF l`;
  return rows[0] ?? null;
}

/** Retries creation when the random public reference collides (very rare). */
async function withFreshRef<T>(fn: (ref: string) => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn(newRef());
    } catch (e) {
      const collided =
        isUniqueViolation(e) &&
        JSON.stringify((e as { meta?: unknown }).meta ?? "").includes("publicRef");
      if (!collided || i >= 4) throw e;
    }
  }
}

// ─── Starting an exchange ────────────────────────────────────────────────────

export async function requestCreditExchange(
  actor: ActorRef,
  input: { listingId: string; method: "MEETUP" | "SHIPPING"; note: string },
) {
  await requireActive(actor.userId);
  const { "exchange.requestExpiryDays": expiryDays } = await loadPlatformConfig();
  const notifications: NewNotification[] = [];

  try {
    const ex = await withFreshRef((publicRef) =>
      txn(async (tx) => {
        const listing = await lockListing(tx, input.listingId);
        if (!listing) throw new ServiceError("NOT_FOUND", "Book not found.");
        if (listing.ownerId === actor.userId)
          throw new ServiceError("FORBIDDEN", "That’s your own book.");
        if (listing.status !== "AVAILABLE")
          throw new ServiceError("LISTING_UNAVAILABLE", "This book isn’t available any more.");
        if (
          (input.method === "MEETUP" && !listing.allowsMeetup) ||
          (input.method === "SHIPPING" && !listing.allowsShipping)
        )
          throw new ServiceError("VALIDATION", "The owner doesn’t offer that handover method.", {
            method: "Choose another way.",
          });

        const ex = await tx.exchange.create({
          data: {
            publicRef,
            type: "CREDIT",
            status: "REQUESTED",
            creditAmount: listing.creditValue,
            method: input.method,
            initiatorId: actor.userId,
            listingId: listing.id,
            note: input.note || null,
            expiresAt: new Date(Date.now() + expiryDays * DAY),
            participants: {
              create: [
                { userId: actor.userId, role: "REQUESTER" },
                { userId: listing.ownerId, role: "OWNER", givesListingId: listing.id },
              ],
            },
            events: {
              create: { type: "REQUESTED", actorId: actor.userId, note: input.note || null },
            },
          },
          select: { id: true, publicRef: true },
        });
        // Decision 8.2: credits are held at request time (fails the whole request if short).
        await reserve(
          actor.userId,
          listing.creditValue,
          key(ex.id, "reserve"),
          `Held: ${listing.title}`,
          ex.id,
          tx,
        );

        const requester = await tx.user.findUniqueOrThrow({
          where: { id: actor.userId },
          select: { name: true },
        });
        notifications.push(
          {
            userId: listing.ownerId,
            type: "EXCHANGE_REQUESTED",
            title: `${firstName(requester.name)} would like ${listing.title}`,
            body: `${listing.creditValue} credits are held for you. Accept or decline within ${expiryDays} days.`,
            href: `/exchanges/${ex.id}`,
            dedupeKey: `exchange:${ex.id}:requested`,
          },
          {
            userId: actor.userId,
            type: "CREDITS_RESERVED",
            title: `${listing.creditValue} credits held for ${listing.title}`,
            body: "They return to you if the request doesn’t go ahead.",
            href: `/exchanges/${ex.id}`,
            dedupeKey: `exchange:${ex.id}:reserved`,
          },
        );
        await notify(notifications, tx);
        return ex;
      }),
    );
    return ex;
  } catch (e) {
    if (isUniqueViolation(e))
      throw new ServiceError("DUPLICATE", "You’ve already asked for this book.");
    throw e;
  }
}

/** A mutual match is required: they want my book, I want theirs, both available. */
async function isMutualMatch(tx: Tx, me: string, mine: string, theirs: string) {
  const rows = await tx.$queryRaw<{ ok: number }[]>`
    SELECT 1 AS ok
    FROM "BookListing" m JOIN "Book" mb ON mb."id" = m."bookId",
         "BookListing" t JOIN "Book" tb ON tb."id" = t."bookId"
    WHERE m."id" = ${mine} AND t."id" = ${theirs} AND m."ownerId" = ${me} AND t."ownerId" <> ${me}
      AND EXISTS (SELECT 1 FROM "WishlistItem" w WHERE w."userId" = t."ownerId"
                  AND w."titleKey" = mb."titleKey" AND (w."authorKey" = '' OR w."authorKey" = mb."authorKey"))
      AND EXISTS (SELECT 1 FROM "WishlistItem" w WHERE w."userId" = ${me}
                  AND w."titleKey" = tb."titleKey" AND (w."authorKey" = '' OR w."authorKey" = tb."authorKey"))`;
  return rows.length > 0;
}

export async function proposeDirectExchange(
  actor: ActorRef,
  input: { myListingId: string; theirListingId: string },
) {
  await requireActive(actor.userId);
  const { "exchange.requestExpiryDays": expiryDays } = await loadPlatformConfig();
  try {
    return await withFreshRef((publicRef) =>
      txn(async (tx) => {
        await lockBooks(tx, [input.myListingId, input.theirListingId]);
        const mine = await lockListing(tx, input.myListingId);
        const theirs = await lockListing(tx, input.theirListingId);
        if (!mine || !theirs || mine.ownerId !== actor.userId || theirs.ownerId === actor.userId)
          throw new ServiceError("NOT_FOUND", "Swap not found.");
        if (mine.status !== "AVAILABLE" || theirs.status !== "AVAILABLE")
          throw new ServiceError(
            "LISTING_UNAVAILABLE",
            "One of these books isn’t available any more.",
          );
        if (!(await isMutualMatch(tx, actor.userId, mine.id, theirs.id)))
          throw new ServiceError(
            "FORBIDDEN",
            "Swaps need a match: each of you wants the other’s book.",
          );

        const ex = await tx.exchange.create({
          data: {
            publicRef,
            type: "DIRECT",
            status: "PROPOSED",
            initiatorId: actor.userId,
            listingId: theirs.id,
            offeredListingId: mine.id,
            expiresAt: new Date(Date.now() + expiryDays * DAY),
            participants: {
              create: [
                { userId: actor.userId, role: "PROPOSER", givesListingId: mine.id },
                { userId: theirs.ownerId, role: "RECIPIENT", givesListingId: theirs.id },
              ],
            },
            events: { create: { type: "PROPOSED", actorId: actor.userId } },
          },
          select: { id: true, publicRef: true },
        });
        const proposer = await tx.user.findUniqueOrThrow({
          where: { id: actor.userId },
          select: { name: true },
        });
        await notify(
          [
            {
              userId: theirs.ownerId,
              type: "EXCHANGE_REQUESTED",
              title: `${firstName(proposer.name)} offers a swap`,
              body: `${mine.title} for your ${theirs.title}. No credits involved.`,
              href: `/exchanges/${ex.id}`,
              dedupeKey: `exchange:${ex.id}:requested`,
            },
          ],
          tx,
        );
        return ex;
      }),
    );
  } catch (e) {
    if (isUniqueViolation(e))
      throw new ServiceError("DUPLICATE", "You’ve already proposed a swap for this book.");
    throw e;
  }
}

// ─── Responding ──────────────────────────────────────────────────────────────

/** Declines every other open request/proposal touching these books ("found another reader"). */
async function autoDeclineOthers(tx: Tx, keepId: string, listingIds: string[]) {
  const others = await tx.exchange.findMany({
    where: {
      id: { not: keepId },
      status: { in: ["REQUESTED", "PROPOSED"] },
      OR: [{ listingId: { in: listingIds } }, { offeredListingId: { in: listingIds } }],
    },
    select: exchangeSelect,
  });
  const notes: NewNotification[] = [];
  for (const o of others) {
    await advance(tx, o, "DECLINED", { closedAt: new Date() });
    await event(tx, o.id, "AUTO_DECLINED", null, "This book found another reader.");
    if (o.type === "CREDIT")
      await release(
        o.initiatorId,
        o.creditAmount!,
        key(o.id, "release"),
        `Released: ${o.listing.title}`,
        o.id,
        tx,
      );
    notes.push({
      userId: o.initiatorId,
      type: "EXCHANGE_DECLINED",
      title: "This book found another reader",
      body: `${o.listing.title} went to someone else.${o.type === "CREDIT" ? ` Your ${o.creditAmount} credits are back.` : ""}`,
      href: `/exchanges/${o.id}`,
      dedupeKey: `exchange:${o.id}:declined`,
    });
  }
  return notes;
}

export async function acceptExchange(actor: ActorRef, exchangeId: string) {
  await requireActive(actor.userId);
  return txn(async (tx) => {
    const ex = await loadLocked(tx, exchangeId);
    const role = roleOf(ex, actor.userId);
    if (!role) throw new ServiceError("NOT_FOUND", "Exchange not found.");
    const to = decide(ex, "accept", role);

    await advance(tx, ex, to, { acceptedAt: new Date(), expiresAt: null });
    // Reserve the book(s). Both must still be available, or nothing happens.
    const ids = heldListingIds(ex);
    const { count } = await tx.bookListing.updateMany({
      where: { id: { in: ids }, status: "AVAILABLE" },
      data: { status: "RESERVED", activeExchangeId: ex.id },
    });
    if (count !== ids.length)
      throw new ServiceError(
        "LISTING_UNAVAILABLE",
        "A book in this exchange isn’t available any more.",
      );
    await event(tx, ex.id, "ACCEPTED", actor.userId);
    await systemMessage(
      tx,
      ex.id,
      `${await nameOf(tx, actor.userId)} accepted. Say hello and agree where and when to hand over the book${ex.type === "DIRECT" ? "s" : ""}.`,
    );

    const notes = await autoDeclineOthers(tx, ex.id, ids);
    notes.push({
      userId: ex.initiatorId,
      type: "EXCHANGE_ACCEPTED",
      title:
        ex.type === "CREDIT"
          ? `Your request for ${ex.listing.title} was accepted`
          : "Your swap was accepted",
      body: "Agree where and when to hand over the book, then both confirm.",
      href: `/exchanges/${ex.id}`,
      dedupeKey: `exchange:${ex.id}:accepted`,
    });
    await notify(notes, tx);
    return { id: ex.id, affectedListings: ids };
  });
}

/** Closes an open request/proposal without it happening: decline (owner), withdraw (requester), expire (system). */
async function closeOpen(
  tx: Tx,
  ex: LoadedExchange,
  ev: "decline" | "withdraw" | "expire",
  role: ActorRole,
  actorId: string | null,
) {
  const to = decide(ex, ev, role);
  await advance(tx, ex, to, {
    closedAt: new Date(),
    ...(ev === "withdraw" && { cancelledById: actorId }),
  });
  await event(
    tx,
    ex.id,
    ev === "decline" ? "DECLINED" : ev === "withdraw" ? "WITHDRAWN" : "EXPIRED",
    actorId,
  );
  if (ex.type === "CREDIT")
    await release(
      ex.initiatorId,
      ex.creditAmount!,
      key(ex.id, "release"),
      `Released: ${ex.listing.title}`,
      ex.id,
      tx,
    );

  const credits = ex.type === "CREDIT" ? ` Your ${ex.creditAmount} credits are back.` : "";
  const notes: NewNotification[] = [];
  if (ev === "decline")
    notes.push({
      userId: ex.initiatorId,
      type: "EXCHANGE_DECLINED",
      title: `${bookTitle(ex)}: not this time`,
      body: `The owner declined.${credits}`,
      href: `/exchanges/${ex.id}`,
      dedupeKey: `exchange:${ex.id}:declined`,
    });
  if (ev === "expire")
    for (const userId of [ex.initiatorId, counterpartyId(ex)])
      notes.push({
        userId,
        type: "EXCHANGE_CANCELLED",
        title: `${bookTitle(ex)}: request expired`,
        body: `It wasn’t answered in time.${userId === ex.initiatorId ? credits : ""}`,
        href: `/exchanges/${ex.id}`,
        dedupeKey: `exchange:${ex.id}:expired`,
      });
  if (ev === "withdraw")
    notes.push({
      userId: counterpartyId(ex),
      type: "EXCHANGE_CANCELLED",
      title: `${bookTitle(ex)}: request withdrawn`,
      body: "The other reader changed their mind.",
      href: `/exchanges/${ex.id}`,
      dedupeKey: `exchange:${ex.id}:withdrawn`,
    });
  await notify(notes, tx);
}

export async function declineExchange(actor: ActorRef, exchangeId: string) {
  return txn(async (tx) => {
    const ex = await loadLocked(tx, exchangeId);
    const role = roleOf(ex, actor.userId);
    if (!role) throw new ServiceError("NOT_FOUND", "Exchange not found.");
    await closeOpen(tx, ex, "decline", role, actor.userId);
    return { id: ex.id, affectedListings: heldListingIds(ex) };
  });
}

export async function withdrawExchange(actor: ActorRef, exchangeId: string) {
  return txn(async (tx) => {
    const ex = await loadLocked(tx, exchangeId);
    const role = roleOf(ex, actor.userId);
    if (!role) throw new ServiceError("NOT_FOUND", "Exchange not found.");
    await closeOpen(tx, ex, "withdraw", role, actor.userId);
    return { id: ex.id, affectedListings: heldListingIds(ex) };
  });
}

// ─── After acceptance ────────────────────────────────────────────────────────

export async function cancelExchange(actor: ActorRef, exchangeId: string, reason: string) {
  return txn(async (tx) => {
    const ex = await loadLocked(tx, exchangeId);
    const role = roleOf(ex, actor.userId);
    if (!role) throw new ServiceError("NOT_FOUND", "Exchange not found.");
    const to = decide(ex, "cancel", role);
    await advance(tx, ex, to, {
      cancelReason: reason,
      cancelledById: actor.userId,
      closedAt: new Date(),
    });
    const ids = heldListingIds(ex);
    await tx.bookListing.updateMany({
      where: { id: { in: ids }, activeExchangeId: ex.id, status: "RESERVED" },
      data: { status: "AVAILABLE", activeExchangeId: null },
    });
    await event(tx, ex.id, "CANCELLED", actor.userId, reason);
    await systemMessage(
      tx,
      ex.id,
      `${await nameOf(tx, actor.userId)} cancelled the exchange: “${reason}”`,
    );
    if (ex.type === "CREDIT")
      await release(
        ex.initiatorId,
        ex.creditAmount!,
        key(ex.id, "release"),
        `Released: ${ex.listing.title}`,
        ex.id,
        tx,
      );
    await tx.userProfile.updateMany({
      where: { userId: actor.userId },
      data: { cancellationCount: { increment: 1 } },
    });
    const other = role === "initiator" ? counterpartyId(ex) : ex.initiatorId;
    await notify(
      [
        {
          userId: other,
          type: "EXCHANGE_CANCELLED",
          title: `${bookTitle(ex)} was cancelled`,
          body: `Reason: ${reason}`,
          href: `/exchanges/${ex.id}`,
          dedupeKey: `exchange:${ex.id}:cancelled`,
        },
      ],
      tx,
    );
    return { id: ex.id, affectedListings: ids };
  });
}

/** Shared by the second confirmation, auto-complete and (Phase 8) admin resolution. */
async function complete(tx: Tx, ex: LoadedExchange) {
  const ids = heldListingIds(ex);
  const { count } = await tx.bookListing.updateMany({
    where: { id: { in: ids }, activeExchangeId: ex.id, status: "RESERVED" },
    data: { status: "EXCHANGED" },
  });
  if (count !== ids.length)
    throw new ServiceError(
      "INVALID_STATE",
      "The books in this exchange are in an unexpected state.",
    );
  const ownerId = ex.listing.ownerId;
  if (ex.type === "CREDIT") {
    await settle(
      {
        payerId: ex.initiatorId,
        payeeId: ownerId,
        amount: ex.creditAmount!,
        exchangeId: ex.id,
        spendDescription: `Book received: ${ex.listing.title}`,
        earnDescription: `Book given: ${ex.listing.title}`,
      },
      tx,
    );
  }
  const people = ex.participants.map((p) => p.userId);
  await tx.userProfile.updateMany({
    where: { userId: { in: people } },
    data: { completedExchangeCount: { increment: 1 } },
  });
  const notes: NewNotification[] = people.map((userId) => ({
    userId,
    type: "EXCHANGE_COMPLETED",
    title: `${bookTitle(ex)}: exchange complete`,
    body: "Thanks for keeping a good book moving.",
    href: `/exchanges/${ex.id}`,
    dedupeKey: `exchange:${ex.id}:completed`,
  }));
  if (ex.type === "CREDIT")
    notes.push({
      userId: ownerId,
      type: "CREDITS_RECEIVED",
      title: `+${ex.creditAmount} credits for ${ex.listing.title}`,
      body: "They’re in your wallet, ready for your next read.",
      href: "/wallet",
      dedupeKey: `exchange:${ex.id}:earned`,
    });
  await notify(notes, tx);
  return ids;
}

export async function confirmHandover(actor: ActorRef, exchangeId: string) {
  return txn(async (tx) => {
    const ex = await loadLocked(tx, exchangeId);
    const role = roleOf(ex, actor.userId);
    if (!role) throw new ServiceError("NOT_FOUND", "Exchange not found.");
    const me = ex.participants.find((p) => p.userId === actor.userId)!;
    const other = ex.participants.find((p) => p.userId !== actor.userId)!;
    const to = decide(ex, "confirm", role, {
      actorConfirmed: Boolean(me.confirmedAt),
      otherConfirmed: Boolean(other.confirmedAt),
    });

    const now = new Date();
    // Only flips null → now, so a double-click can't confirm twice.
    const { count } = await tx.exchangeParticipant.updateMany({
      where: { exchangeId: ex.id, userId: actor.userId, confirmedAt: null },
      data: { confirmedAt: now },
    });
    if (count !== 1)
      throw new ServiceError("INVALID_STATE", "You’ve already confirmed this handover.");
    await event(tx, ex.id, "CONFIRMED", actor.userId);
    await systemMessage(tx, ex.id, `${await nameOf(tx, actor.userId)} confirmed the handover.`);

    if (to === "COMPLETED") {
      await advance(tx, ex, "COMPLETED", { completedAt: now, closedAt: now });
      await event(tx, ex.id, "COMPLETED", null);
      await systemMessage(
        tx,
        ex.id,
        "Both of you confirmed. This exchange is complete. Happy reading!",
      );
      return { id: ex.id, status: to, affectedListings: await complete(tx, ex) };
    }
    await advance(tx, ex, to, { firstConfirmedAt: ex.firstConfirmedAt ?? now });
    const { "exchange.autoCompleteDays": days } = await loadPlatformConfig();
    await notify(
      [
        {
          userId: other.userId,
          type: "CONFIRMATION_REQUESTED",
          title: `${bookTitle(ex)}: please confirm the handover`,
          body: `The other reader says it’s done. Confirm, or report a problem, within ${days} days. After that it completes automatically.`,
          href: `/exchanges/${ex.id}`,
          dedupeKey: `exchange:${ex.id}:confirm-requested`,
        },
      ],
      tx,
    );
    return { id: ex.id, status: to, affectedListings: [] as string[] };
  });
}

export async function openDispute(actor: ActorRef, exchangeId: string, reason: string) {
  return txn(async (tx) => {
    const ex = await loadLocked(tx, exchangeId);
    const role = roleOf(ex, actor.userId);
    if (!role) throw new ServiceError("NOT_FOUND", "Exchange not found.");
    const to = decide(ex, "dispute", role);
    await advance(tx, ex, to, {
      disputeReason: reason,
      disputedById: actor.userId,
      disputedAt: new Date(),
    });
    // Every dispute lands in the admin queue.
    await tx.report.create({
      data: {
        type: "DISPUTE",
        reporterId: actor.userId,
        exchangeId: ex.id,
        targetUserId: role === "initiator" ? counterpartyId(ex) : ex.initiatorId,
        reason: "OTHER",
        details: reason,
      },
    });
    await event(tx, ex.id, "DISPUTED", actor.userId, reason);
    await systemMessage(
      tx,
      ex.id,
      `${await nameOf(tx, actor.userId)} reported a problem. Shelfy will review this exchange; until then nothing moves.`,
    );
    const other = role === "initiator" ? counterpartyId(ex) : ex.initiatorId;
    await notify(
      [
        {
          userId: other,
          type: "EXCHANGE_CANCELLED",
          title: `${bookTitle(ex)} is under review`,
          body: "The other reader reported a problem. Shelfy will look into it; credits and books stay frozen until then.",
          href: `/exchanges/${ex.id}`,
          dedupeKey: `exchange:${ex.id}:disputed`,
        },
      ],
      tx,
    );
    return { id: ex.id, affectedListings: [] as string[] };
  });
}

// ─── Scheduled jobs ─────────────────────────────────────────────────────────

/** Open requests/proposals past their expiry → EXPIRED (credits released). */
export async function expireDueExchanges(now = new Date()) {
  const due = await db.exchange.findMany({
    where: { status: { in: ["REQUESTED", "PROPOSED"] }, expiresAt: { lt: now } },
    select: { id: true },
    take: 200,
  });
  let done = 0;
  for (const { id } of due) {
    try {
      await txn(async (tx) => closeOpen(tx, await loadLocked(tx, id), "expire", "system", null));
      done++;
    } catch (e) {
      if (!(e instanceof ServiceError && e.code === "INVALID_STATE")) throw e; // someone acted first
    }
  }
  return done;
}

/** Decision 8.3: one side confirmed N days ago and the other neither confirmed nor disputed → COMPLETED. */
export async function autoCompleteDueExchanges(now = new Date()) {
  const { "exchange.autoCompleteDays": days } = await loadPlatformConfig();
  const due = await db.exchange.findMany({
    where: {
      status: "AWAITING_CONFIRMATION",
      firstConfirmedAt: { lt: new Date(now.getTime() - days * DAY) },
    },
    select: { id: true },
    take: 200,
  });
  const affected: string[] = [];
  for (const { id } of due) {
    try {
      await txn(async (tx) => {
        const ex = await loadLocked(tx, id);
        const to = decide(ex, "autoComplete", "system");
        await advance(tx, ex, to, { completedAt: now, closedAt: now });
        await event(
          tx,
          ex.id,
          "AUTO_COMPLETED",
          null,
          `Completed automatically ${days} days after the first confirmation.`,
        );
        await systemMessage(
          tx,
          ex.id,
          `Completed automatically ${days} days after the first confirmation.`,
        );
        affected.push(...(await complete(tx, ex)));
      });
    } catch (e) {
      if (!(e instanceof ServiceError && e.code === "INVALID_STATE")) throw e;
    }
  }
  return { completed: due.length, affectedListings: affected };
}

/**
 * When an owner pauses or removes a book, open requests/proposals on it are declined
 * and held credits go back. Runs inside the caller's transaction.
 */
export async function declineOpenForListing(tx: Tx, listingId: string, why: string) {
  const open = await tx.exchange.findMany({
    where: {
      status: { in: ["REQUESTED", "PROPOSED"] },
      OR: [{ listingId }, { offeredListingId: listingId }],
    },
    select: exchangeSelect,
  });
  const notes: NewNotification[] = [];
  for (const o of open) {
    await advance(tx, o, "DECLINED", { closedAt: new Date() });
    await event(tx, o.id, "AUTO_DECLINED", null, why);
    if (o.type === "CREDIT")
      await release(
        o.initiatorId,
        o.creditAmount!,
        key(o.id, "release"),
        `Released: ${o.listing.title}`,
        o.id,
        tx,
      );
    const notify_ = o.initiatorId === o.listing.ownerId ? counterpartyId(o) : o.initiatorId;
    notes.push({
      userId: notify_,
      type: "EXCHANGE_DECLINED",
      title: `${bookTitle(o)} is no longer available`,
      body: `${why}${o.type === "CREDIT" ? ` Your ${o.creditAmount} credits are back.` : ""}`,
      href: `/exchanges/${o.id}`,
      dedupeKey: `exchange:${o.id}:declined`,
    });
  }
  await notify(notes, tx);
  return open.length;
}

// ─── Meetup / shipping plan (Phase 7) ───────────────────────────────────────

const IST_OFFSET = "+05:30"; // launch geography is India only (decision 8.4)
const planWhen = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

/** "2026-12-01T17:30" from a datetime-local input → a Date in India time. */
function parseLocalTime(v: string): Date | null {
  if (!v) return null;
  const withZone = /[zZ]|[+-]\d\d:\d\d$/.test(v)
    ? v
    : `${v.length === 16 ? `${v}:00` : v}${IST_OFFSET}`;
  const d = new Date(withZone);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Propose (or change) the handover plan. Changing an agreed plan needs agreement again. */
export async function proposeMeetupPlan(actor: ActorRef, input: MeetupPlanInput) {
  return txn(async (tx) => {
    const ex = await loadLocked(tx, input.exchangeId);
    const role = roleOf(ex, actor.userId);
    if (!role) throw new ServiceError("NOT_FOUND", "Exchange not found.");
    if (ex.status !== "ACCEPTED" && ex.status !== "READY")
      throw new ServiceError(
        "INVALID_STATE",
        "The plan can only change before anyone confirms the handover.",
      );

    if (ex.type === "CREDIT") {
      const l = await tx.bookListing.findUniqueOrThrow({
        where: { id: ex.listingId },
        select: { allowsMeetup: true, allowsShipping: true },
      });
      if (
        (input.method === "MEETUP" && !l.allowsMeetup) ||
        (input.method === "SHIPPING" && !l.allowsShipping)
      )
        throw new ServiceError("VALIDATION", "The owner doesn’t offer that handover method.", {
          method: "Choose the other option.",
        });
    }
    const time = input.method === "MEETUP" ? parseLocalTime(input.proposedTime) : null;
    if (time) {
      const now = Date.now();
      if (time.getTime() < now - 60_000 || time.getTime() > now + 90 * DAY)
        throw new ServiceError("VALIDATION", "Pick a time in the next 90 days.", {
          proposedTime: "Pick a time in the next 90 days.",
        });
    }

    if (ex.status === "READY") await advance(tx, ex, decide(ex, "revisePlan", role));
    const data = {
      method: input.method,
      publicPlace: input.method === "MEETUP" ? input.publicPlace : null,
      proposedTime: time,
      shippingNote: input.method === "SHIPPING" ? input.shippingNote : null,
      proposedById: actor.userId,
      agreedById: null,
      agreedAt: null,
    } as const;
    await tx.meetupPlan.upsert({
      where: { exchangeId: ex.id },
      create: { exchangeId: ex.id, ...data },
      update: data,
    });
    await tx.exchange.updateMany({ where: { id: ex.id }, data: { method: input.method } });
    await event(tx, ex.id, "PLAN_PROPOSED", actor.userId);
    const who = await nameOf(tx, actor.userId);
    await systemMessage(
      tx,
      ex.id,
      input.method === "MEETUP"
        ? `${who} suggested meeting at ${input.publicPlace}${time ? `, ${planWhen.format(time)}` : ""}.`
        : `${who} suggested shipping: “${input.shippingNote}”`,
    );
    return { id: ex.id };
  });
}

/** The *other* reader agrees to the current plan → READY ("Ready to exchange"). */
export async function agreeMeetupPlan(actor: ActorRef, exchangeId: string) {
  return txn(async (tx) => {
    const ex = await loadLocked(tx, exchangeId);
    const role = roleOf(ex, actor.userId);
    if (!role) throw new ServiceError("NOT_FOUND", "Exchange not found.");
    const plan = await tx.meetupPlan.findUnique({
      where: { exchangeId },
      select: { proposedById: true, agreedById: true },
    });
    if (!plan) throw new ServiceError("INVALID_STATE", "There’s no plan to agree to yet.");
    if (plan.proposedById === actor.userId)
      throw new ServiceError("FORBIDDEN", "The other reader needs to agree to your plan.");
    const to = decide(ex, "agreePlan", role);
    await advance(tx, ex, to);
    await tx.meetupPlan.update({
      where: { exchangeId },
      data: { agreedById: actor.userId, agreedAt: new Date() },
    });
    await event(tx, ex.id, "PLAN_AGREED", actor.userId);
    await systemMessage(
      tx,
      ex.id,
      `${await nameOf(tx, actor.userId)} agreed to the plan. You’re ready to exchange.`,
    );
    return { id: ex.id };
  });
}

// ─── Admin: dispute resolution (Phase 8) ────────────────────────────────────

/**
 * Resolves a DISPUTED exchange. "complete" settles exactly like a normal completion;
 * "cancel" refunds held credits (ledger REFUND, shown as "Refunded") and puts the
 * book(s) back on the shelf or hides them. Audited; closes the dispute report.
 */
export async function resolveDispute(
  actor: ActorRef,
  input: {
    exchangeId: string;
    outcome: "complete" | "cancel";
    listingOutcome: "AVAILABLE" | "HIDDEN";
    reason: string;
  },
) {
  const { adminId } = await requireAdmin(actor);
  return txn(async (tx) => {
    const ex = await loadLocked(tx, input.exchangeId);
    const to = decide(
      ex,
      input.outcome === "complete" ? "resolveComplete" : "resolveCancel",
      "admin",
    );
    const now = new Date();
    let affected: string[] = heldListingIds(ex);

    if (to === "COMPLETED") {
      await advance(tx, ex, to, { completedAt: now, closedAt: now });
      await event(tx, ex.id, "RESOLVED_COMPLETED", adminId, input.reason);
      await systemMessage(tx, ex.id, "Shelfy reviewed the problem and completed this exchange.");
      affected = await complete(tx, ex);
    } else {
      await advance(tx, ex, to, {
        closedAt: now,
        cancelReason: `Resolved by Shelfy: ${input.reason}`,
      });
      await tx.bookListing.updateMany({
        where: { id: { in: affected }, activeExchangeId: ex.id, status: "RESERVED" },
        data:
          input.listingOutcome === "HIDDEN"
            ? { status: "HIDDEN", activeExchangeId: null, moderationNote: input.reason }
            : { status: "AVAILABLE", activeExchangeId: null },
      });
      if (ex.type === "CREDIT")
        await refund(
          ex.initiatorId,
          ex.creditAmount!,
          key(ex.id, "refund"),
          `Refunded: ${ex.listing.title}`,
          ex.id,
          tx,
        );
      await event(tx, ex.id, "RESOLVED_CANCELLED", adminId, input.reason);
      await systemMessage(
        tx,
        ex.id,
        `Shelfy reviewed the problem and cancelled this exchange.${ex.type === "CREDIT" ? " Held credits were refunded." : ""}`,
      );
      await notify(
        ex.participants.map((p) => ({
          userId: p.userId,
          type: "EXCHANGE_CANCELLED" as const,
          title: `${bookTitle(ex)}: resolved by Shelfy`,
          body:
            ex.type === "CREDIT" && p.userId === ex.initiatorId
              ? `Cancelled. Your ${ex.creditAmount} credits were refunded.`
              : "Cancelled after review.",
          href: `/exchanges/${ex.id}`,
          dedupeKey: `exchange:${ex.id}:resolved`,
        })),
        tx,
      );
    }
    await tx.report.updateMany({
      where: { exchangeId: ex.id, type: "DISPUTE", status: { in: ["OPEN", "IN_REVIEW"] } },
      data: {
        status: "RESOLVED",
        resolution: input.reason,
        resolvedById: adminId,
        resolvedAt: now,
      },
    });
    await audit(tx, {
      adminId,
      action: "dispute.resolve",
      targetType: "Exchange",
      targetId: ex.id,
      before: { status: ex.status },
      after: {
        status: to,
        listingOutcome: to === "CANCELLED" ? input.listingOutcome : "EXCHANGED",
      },
      reason: input.reason,
    });
    return { id: ex.id, status: to, affectedListings: affected };
  });
}
