import "server-only";
import { listNotifications } from "./notifications";

const relative = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });

function ago(d: Date, now: number) {
  const mins = Math.round((d.getTime() - now) / 60_000);
  if (mins > -1) return "Just now";
  if (mins > -60) return relative.format(mins, "minute");
  const hours = Math.round(mins / 60);
  if (hours > -24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

/** Notification rows ready for display. Request-time only (reads the clock). */
export async function notificationRows(userId: string, cursor?: string | null) {
  const now = Date.now();
  const page = await listNotifications(userId, cursor);
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((n) => ({
      id: n.id,
      type: n.type as string,
      // Only in-app paths (notifications are server-made; stay defensive anyway).
      href: n.href.startsWith("/") && !n.href.startsWith("//") ? n.href : "/notifications",
      title: n.title,
      body: n.body,
      read: Boolean(n.readAt),
      when: ago(n.createdAt, now),
    })),
  };
}
