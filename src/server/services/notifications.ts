import "server-only";
import type { NotificationType, Prisma } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";

type Client = Prisma.TransactionClient | typeof db;

export type NewNotification = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  /** Same key for the same user = never notified twice. */
  dedupeKey: string;
};

/** Inserts notifications, silently skipping ones already sent. Returns how many were new. */
export async function notify(items: NewNotification[], client: Client = db) {
  if (!items.length) return 0;
  const { count } = await client.notification.createMany({ data: items, skipDuplicates: true });
  return count;
}

export const notificationsTag = (userId: string) => `notifications:${userId}`;

export async function unreadCount(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

const PAGE = 30;

/** Newest first, keyset-paginated on (createdAt, id). */
export async function listNotifications(userId: string, cursor?: string | null) {
  let before: { createdAt: Date; id: string } | null = null;
  if (cursor) {
    const [ts, id] = cursor.split("|");
    if (ts && id && !Number.isNaN(Number(ts))) before = { createdAt: new Date(Number(ts)), id };
  }
  const rows = await db.notification.findMany({
    where: {
      userId,
      ...(before && {
        OR: [
          { createdAt: { lt: before.createdAt } },
          { createdAt: before.createdAt, id: { lt: before.id } },
        ],
      }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    select: {
      id: true,
      type: true,
      title: true,
      body: true,
      href: true,
      readAt: true,
      createdAt: true,
    },
  });
  const items = rows.slice(0, PAGE);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > PAGE && last ? `${last.createdAt.getTime()}|${last.id}` : null,
  };
}

/** Marks one of the user's own notifications read; returns its link. */
export async function markRead(userId: string, id: string) {
  await db.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: new Date() },
  });
  const n = await db.notification.findFirst({ where: { id, userId }, select: { href: true } });
  return n?.href ?? null;
}

export async function markAllRead(userId: string) {
  await db.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
}
