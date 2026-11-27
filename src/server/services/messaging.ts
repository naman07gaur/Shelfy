import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import { firstName } from "@/lib/format";
import { ServiceError } from "./errors";
import { notify } from "./notifications";

type Tx = Prisma.TransactionClient;

/** Chat is open from acceptance until the exchange ends; afterwards it's read-only. */
export const CHAT_OPEN = ["ACCEPTED", "READY", "AWAITING_CONFIRMATION", "DISPUTED"] as const;
/** Chat exists (readable) once an exchange has been accepted. */
const CHAT_VISIBLE = [...CHAT_OPEN, "COMPLETED", "CANCELLED"] as const;

/** A line from Shelfy in the conversation ("Omar confirmed the handover"). */
export function systemMessage(tx: Tx, exchangeId: string, body: string) {
  return tx.message.create({ data: { exchangeId, kind: "SYSTEM", body } });
}

async function participantContext(exchangeId: string, userId: string) {
  const ex = await db.exchange.findUnique({
    where: { id: exchangeId },
    select: {
      id: true,
      status: true,
      acceptedAt: true,
      listing: { select: { title: true } },
      participants: {
        select: { userId: true, lastReadMessageAt: true, user: { select: { name: true } } },
      },
    },
  });
  const me = ex?.participants.find((p) => p.userId === userId);
  // Same answer for "doesn't exist" and "not yours": no probing other people's chats.
  if (!ex || !me) throw new ServiceError("NOT_FOUND", "Conversation not found.");
  return { ex, me, other: ex.participants.find((p) => p.userId !== userId)! };
}

export async function sendMessage(actor: { userId: string }, exchangeId: string, body: string) {
  const { ex, other } = await participantContext(exchangeId, actor.userId);
  if (!(CHAT_OPEN as readonly string[]).includes(ex.status))
    throw new ServiceError(
      "INVALID_STATE",
      ex.acceptedAt ? "This conversation has closed." : "Chat opens once the request is accepted.",
    );

  return db.$transaction(async (tx) => {
    // Re-check under a row lock so a message can't slip in after the exchange closes.
    const locked = await tx.$queryRaw<{ status: string }[]>`
      SELECT "status"::text AS "status" FROM "Exchange" WHERE "id" = ${exchangeId} FOR SHARE`;
    if (!locked[0] || !(CHAT_OPEN as readonly string[]).includes(locked[0].status))
      throw new ServiceError("INVALID_STATE", "This conversation has closed.");

    const msg = await tx.message.create({
      data: { exchangeId, senderId: actor.userId, kind: "USER", body },
      select: { id: true, createdAt: true },
    });
    await tx.exchangeParticipant.update({
      where: { exchangeId_userId: { exchangeId, userId: actor.userId } },
      data: { lastReadMessageAt: msg.createdAt },
    });
    // One "new message" notification per unread stretch, not one per message.
    const pending = await tx.notification.count({
      where: {
        userId: other.userId,
        type: "NEW_MESSAGE",
        readAt: null,
        href: `/exchanges/${exchangeId}#chat`,
      },
    });
    if (!pending) {
      const sender = await tx.user.findUniqueOrThrow({
        where: { id: actor.userId },
        select: { name: true },
      });
      await notify(
        [
          {
            userId: other.userId,
            type: "NEW_MESSAGE",
            title: `New message from ${firstName(sender.name)}`,
            body: body.length > 120 ? `${body.slice(0, 117)}…` : body,
            href: `/exchanges/${exchangeId}#chat`,
            dedupeKey: `message:${msg.id}`,
          },
        ],
        tx,
      );
    }
    return msg;
  });
}

export type ChatMessage = {
  id: string;
  mine: boolean;
  system: boolean;
  author: string | null;
  body: string;
  at: string;
};

/**
 * Messages after a cursor (for polling), oldest first. Reading marks the conversation
 * read for this participant and clears its message notifications.
 */
export async function getMessages(
  actor: { userId: string },
  exchangeId: string,
  after?: string | null,
) {
  const { ex } = await participantContext(exchangeId, actor.userId);
  if (!(CHAT_VISIBLE as readonly string[]).includes(ex.status) || !ex.acceptedAt)
    return { messages: [] as ChatMessage[], open: false, cursor: after ?? null };

  let since: { createdAt: Date; id: string } | null = null;
  if (after) {
    const [ts, id] = after.split("|");
    if (ts && id && !Number.isNaN(Number(ts))) since = { createdAt: new Date(Number(ts)), id };
  }
  const rows = await db.message.findMany({
    where: {
      exchangeId,
      ...(since && {
        OR: [
          { createdAt: { gt: since.createdAt } },
          { createdAt: since.createdAt, id: { gt: since.id } },
        ],
      }),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 200,
    select: { id: true, senderId: true, kind: true, body: true, createdAt: true },
  });
  const names = new Map(ex.participants.map((p) => [p.userId, firstName(p.user.name)]));
  const last = rows.at(-1);
  const now = new Date();
  await db.exchangeParticipant.update({
    where: { exchangeId_userId: { exchangeId, userId: actor.userId } },
    data: { lastReadMessageAt: now },
  });
  await db.notification.updateMany({
    where: {
      userId: actor.userId,
      type: "NEW_MESSAGE",
      readAt: null,
      href: `/exchanges/${exchangeId}#chat`,
    },
    data: { readAt: now },
  });
  return {
    messages: rows.map<ChatMessage>((m) => ({
      id: m.id,
      mine: m.senderId === actor.userId,
      system: m.kind === "SYSTEM",
      author: m.senderId ? (names.get(m.senderId) ?? null) : null,
      body: m.body,
      at: m.createdAt.toISOString(),
    })),
    open: (CHAT_OPEN as readonly string[]).includes(ex.status),
    cursor: last ? `${last.createdAt.getTime()}|${last.id}` : (after ?? null),
  };
}

/** Unread = messages from the other reader (or Shelfy) since I last read. */
export async function unreadMessageCount(userId: string) {
  const rows = await db.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM "ExchangeParticipant" p
    JOIN "Message" m ON m."exchangeId" = p."exchangeId"
    WHERE p."userId" = ${userId}
      AND (m."senderId" IS NULL OR m."senderId" <> ${userId})
      AND (p."lastReadMessageAt" IS NULL OR m."createdAt" > p."lastReadMessageAt")`;
  return rows[0]?.n ?? 0;
}

/** Inbox: every exchange with a conversation, newest activity first. */
export async function listConversations(userId: string) {
  const rows = await db.$queryRaw<
    {
      exchangeId: string;
      status: string;
      title: string;
      otherName: string;
      otherHandle: string | null;
      otherAvatar: string | null;
      lastBody: string | null;
      lastAt: Date | null;
      lastMine: boolean | null;
      unread: number;
    }[]
  >`
    SELECT e."id" AS "exchangeId", e."status"::text AS "status", l."title",
      ou."name" AS "otherName", op."handle" AS "otherHandle", op."avatarKey" AS "otherAvatar",
      lm."body" AS "lastBody", lm."createdAt" AS "lastAt", (lm."senderId" = ${userId}) AS "lastMine",
      (SELECT count(*)::int FROM "Message" m WHERE m."exchangeId" = e."id"
         AND (m."senderId" IS NULL OR m."senderId" <> ${userId})
         AND (me."lastReadMessageAt" IS NULL OR m."createdAt" > me."lastReadMessageAt")) AS "unread"
    FROM "ExchangeParticipant" me
    JOIN "Exchange" e ON e."id" = me."exchangeId" AND e."acceptedAt" IS NOT NULL
    JOIN "BookListing" l ON l."id" = e."listingId"
    JOIN "ExchangeParticipant" other ON other."exchangeId" = e."id" AND other."userId" <> me."userId"
    JOIN "User" ou ON ou."id" = other."userId"
    LEFT JOIN "UserProfile" op ON op."userId" = ou."id"
    LEFT JOIN LATERAL (
      SELECT m."body", m."createdAt", m."senderId" FROM "Message" m
      WHERE m."exchangeId" = e."id" ORDER BY m."createdAt" DESC, m."id" DESC LIMIT 1
    ) lm ON TRUE
    WHERE me."userId" = ${userId}
    ORDER BY coalesce(lm."createdAt", e."acceptedAt") DESC
    LIMIT 100`;
  return rows.map((r) => ({
    exchangeId: r.exchangeId,
    status: r.status,
    title: r.title,
    other: {
      firstName: firstName(r.otherName),
      handle: r.otherHandle,
      avatarUrl: r.otherAvatar ? storage.url(r.otherAvatar) : null,
    },
    last: r.lastBody
      ? { body: r.lastBody, at: r.lastAt!.toISOString(), mine: Boolean(r.lastMine) }
      : null,
    unread: r.unread,
  }));
}
export type Conversation = Awaited<ReturnType<typeof listConversations>>[number];
