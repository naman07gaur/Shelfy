import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import {
  availableActions,
  type ActorRole,
  type ExchangeEvent,
  type ExchangeStatus,
} from "@/server/domain/exchange-machine";
import { firstName, publicName } from "@/lib/format";
import { loadPlatformConfig } from "./config";

/**
 * Reads for the exchange pages. Participants see each other's *public* summary only
 * (first name + initial, handle, avatar, neighbourhood): never emails or exact locations.
 */

const bookSelect = {
  id: true,
  title: true,
  author: true,
  creditValue: true,
  ownerId: true,
  area: { select: { name: true, city: { select: { name: true } } } },
  images: { where: { position: 0 }, select: { keyThumb: true, blurDataUrl: true }, take: 1 },
} satisfies Prisma.BookListingSelect;

type BookRow = Prisma.BookListingGetPayload<{ select: typeof bookSelect }>;

const book = (b: BookRow) => ({
  id: b.id,
  title: b.title,
  author: b.author,
  creditValue: b.creditValue,
  area: b.area.name,
  city: b.area.city.name,
  coverUrl: b.images[0] ? storage.url(b.images[0].keyThumb) : null,
  blurDataUrl: b.images[0]?.blurDataUrl ?? null,
});
export type ExchangeBook = ReturnType<typeof book>;

const personSelect = {
  id: true,
  name: true,
  profile: { select: { handle: true, avatarKey: true, area: { select: { name: true } } } },
} satisfies Prisma.UserSelect;
type PersonRow = Prisma.UserGetPayload<{ select: typeof personSelect }>;

const person = (u: PersonRow) => ({
  name: publicName(u.name),
  firstName: firstName(u.name),
  handle: u.profile?.handle ?? null,
  avatarUrl: u.profile?.avatarKey ? storage.url(u.profile.avatarKey) : null,
  area: u.profile?.area?.name ?? null,
});

const ACTIVE: ExchangeStatus[] = ["ACCEPTED", "READY", "AWAITING_CONFIRMATION", "DISPUTED"];
const OPEN: ExchangeStatus[] = ["REQUESTED", "PROPOSED"];
const CLOSED: ExchangeStatus[] = ["COMPLETED", "DECLINED", "CANCELLED", "EXPIRED"];

export type ExchangeTab = "active" | "requests" | "history";

export async function listMyExchanges(userId: string, tab: ExchangeTab) {
  const statuses = tab === "active" ? ACTIVE : tab === "requests" ? OPEN : CLOSED;
  const rows = await db.exchange.findMany({
    where: { status: { in: statuses }, participants: { some: { userId } } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true,
      publicRef: true,
      type: true,
      status: true,
      creditAmount: true,
      initiatorId: true,
      updatedAt: true,
      listing: { select: bookSelect },
      offeredListing: { select: bookSelect },
      participants: { select: { userId: true, confirmedAt: true, user: { select: personSelect } } },
    },
  });
  return rows.map((r) => {
    const role: ActorRole = r.initiatorId === userId ? "initiator" : "counterparty";
    const me = r.participants.find((p) => p.userId === userId)!;
    const other = r.participants.find((p) => p.userId !== userId)!;
    const actions = availableActions(r.type, r.status as ExchangeStatus, role, {
      actorConfirmed: Boolean(me.confirmedAt),
      otherConfirmed: Boolean(other.confirmedAt),
    }).filter((a) => a !== "dispute" && a !== "agreePlan" && a !== "cancel" && a !== "withdraw");
    // What I receive / what I give, from my point of view.
    const requested = book(r.listing);
    const offered = r.offeredListing ? book(r.offeredListing) : null;
    const iOwnRequested = r.listing.ownerId === userId;
    return {
      id: r.id,
      publicRef: r.publicRef,
      type: r.type,
      status: r.status as ExchangeStatus,
      direction: role === "initiator" ? ("outgoing" as const) : ("incoming" as const),
      creditAmount: r.creditAmount,
      gives: iOwnRequested ? requested : offered,
      gets: iOwnRequested ? offered : requested,
      other: person(other.user),
      needsMe: actions.length > 0,
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}
export type ExchangeListItem = Awaited<ReturnType<typeof listMyExchanges>>[number];

/** Full detail for a participant; null for anyone else (callers 404). */
export async function getExchangeForParticipant(id: string, userId: string) {
  const r = await db.exchange.findUnique({
    where: { id },
    select: {
      id: true,
      publicRef: true,
      type: true,
      status: true,
      creditAmount: true,
      method: true,
      note: true,
      initiatorId: true,
      cancelReason: true,
      disputeReason: true,
      expiresAt: true,
      firstConfirmedAt: true,
      acceptedAt: true,
      createdAt: true,
      meetupPlan: {
        select: {
          method: true,
          publicPlace: true,
          proposedTime: true,
          shippingNote: true,
          proposedById: true,
          agreedById: true,
        },
      },
      listing: { select: { ...bookSelect, allowsMeetup: true, allowsShipping: true } },
      offeredListing: { select: bookSelect },
      participants: {
        select: { userId: true, role: true, confirmedAt: true, user: { select: personSelect } },
      },
      events: {
        orderBy: { createdAt: "asc" },
        select: { id: true, type: true, actorId: true, note: true, createdAt: true },
      },
    },
  });
  if (!r) return null;
  const me = r.participants.find((p) => p.userId === userId);
  if (!me) return null;
  const other = r.participants.find((p) => p.userId !== userId)!;
  const role: ActorRole = r.initiatorId === userId ? "initiator" : "counterparty";
  const ctx = {
    actorConfirmed: Boolean(me.confirmedAt),
    otherConfirmed: Boolean(other.confirmedAt),
  };
  const actions: ExchangeEvent[] = availableActions(
    r.type,
    r.status as ExchangeStatus,
    role,
    ctx,
  ).filter(
    (a) => a !== "agreePlan", // meetup planning arrives with messaging (Phase 7)
  );
  const { "exchange.autoCompleteDays": days } = await loadPlatformConfig();
  const names = new Map(r.participants.map((p) => [p.userId, firstName(p.user.name)]));
  const iOwnRequested = r.listing.ownerId === userId;
  const requested = book(r.listing);
  const offered = r.offeredListing ? book(r.offeredListing) : null;

  return {
    id: r.id,
    publicRef: r.publicRef,
    type: r.type,
    status: r.status as ExchangeStatus,
    role,
    myRole: me.role,
    creditAmount: r.creditAmount,
    method: r.method,
    note: r.note,
    cancelReason: r.cancelReason,
    disputeReason: r.disputeReason,
    expiresAt: r.expiresAt?.toISOString() ?? null,
    autoCompleteAt:
      r.status === "AWAITING_CONFIRMATION" && r.firstConfirmedAt
        ? new Date(r.firstConfirmedAt.getTime() + days * 86_400_000).toISOString()
        : null,
    iConfirmed: ctx.actorConfirmed,
    otherConfirmed: ctx.otherConfirmed,
    gives: iOwnRequested ? requested : offered,
    gets: iOwnRequested ? offered : requested,
    other: person(other.user),
    actions,
    chatAvailable: Boolean(r.acceptedAt),
    planEditable: r.status === "ACCEPTED" || r.status === "READY",
    allowsMeetup: r.type === "DIRECT" || r.listing.allowsMeetup,
    allowsShipping: r.type === "DIRECT" || r.listing.allowsShipping,
    plan: r.meetupPlan
      ? {
          method: r.meetupPlan.method,
          publicPlace: r.meetupPlan.publicPlace,
          proposedTime: r.meetupPlan.proposedTime?.toISOString() ?? null,
          shippingNote: r.meetupPlan.shippingNote,
          proposedByMe: r.meetupPlan.proposedById === userId,
          proposerName: names.get(r.meetupPlan.proposedById) ?? "The other reader",
          agreed: Boolean(r.meetupPlan.agreedById),
        }
      : null,
    timeline: r.events.map((e) => ({
      id: e.id,
      type: e.type,
      who: e.actorId
        ? e.actorId === userId
          ? "You"
          : (names.get(e.actorId) ?? "A reader")
        : "Shelfy",
      note: e.note,
      at: e.createdAt.toISOString(),
    })),
  };
}
export type ExchangeDetail = NonNullable<Awaited<ReturnType<typeof getExchangeForParticipant>>>;

/** For a book page: the viewer's own open/active exchange on it, if any. */
export async function myExchangeForListing(userId: string, listingId: string) {
  return db.exchange.findFirst({
    where: {
      initiatorId: userId,
      status: { in: [...OPEN, ...ACTIVE] },
      OR: [{ listingId }, { offeredListingId: listingId }],
    },
    select: { id: true, status: true },
  });
}

export async function participantIds(exchangeId: string) {
  return (
    await db.exchangeParticipant.findMany({ where: { exchangeId }, select: { userId: true } })
  ).map((p) => p.userId);
}
