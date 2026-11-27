"use server";

import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import type { Route } from "next";
import { RATE_LIMITS } from "@/config/security";
import { getActor, type Actor } from "@/server/auth/session";
import { checkRateLimit, retryMessage } from "@/server/infra/rate-limit";
import { rateKey } from "@/server/infra/request";
import { fail, ServiceError, type ActionResult } from "@/server/services/errors";
import { dismissDirectMatch } from "@/server/services/matching";
import { markAllRead, markRead } from "@/server/services/notifications";
import { notificationRows } from "@/server/services/notification-view";
import { loadViewer, searchListings, suggestBooks } from "@/server/services/search";
import { addWish, removeWish, removeWishForBook, wishlistTag } from "@/server/services/wishlist";
import { toFieldErrors } from "@/lib/validation/auth";
import { searchParamsSchema } from "@/lib/validation/search";
import { addWishSchema } from "@/lib/validation/wishlist";
import { logError } from "@/server/infra/logger";

async function requireActor(next = "/discover"): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect(`/login?next=${encodeURIComponent(next)}` as Route);
  return actor;
}

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;

// ─── Search ──────────────────────────────────────────────────────────────────

/** "Load more" on Discover: the next page for the same filters. */
export async function loadMoreListingsAction(filters: unknown, cursor: unknown) {
  const parsed = searchParamsSchema.safeParse(filters ?? {});
  if (!parsed.success || typeof cursor !== "string" || cursor.length > 64)
    return { items: [], nextCursor: null };
  const actor = await getActor();
  return searchListings(parsed.data, actor ? await loadViewer(actor.userId) : null, cursor);
}

/** Typeahead (debounced on the client). */
export async function suggestBooksAction(q: unknown) {
  if (typeof q !== "string") return [];
  return suggestBooks(q.slice(0, 80));
}

// ─── Wishlist ────────────────────────────────────────────────────────────────

export async function addWishAction(
  input: unknown,
): Promise<ActionResult<{ id: string; created: boolean }>> {
  const actor = await requireActor("/wishlist");
  const parsed = addWishSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const limited = await checkRateLimit(
    rateKey("wish:user", actor.userId),
    RATE_LIMITS.wishlistWritePerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));
  try {
    const result = await addWish(actor, parsed.data);
    updateTag(wishlistTag(actor.userId));
    refresh();
    return { ok: true, data: result };
  } catch (e) {
    if (e instanceof ServiceError) return fail(e.code, e.message, e.fieldErrors);
    logError(e, "action failed");
    return fail("INTERNAL", "Something went wrong. Please try again.");
  }
}

export async function removeWishAction(id: unknown): Promise<ActionResult> {
  const actor = await requireActor("/wishlist");
  if (!isId(id)) return fail("VALIDATION", "Unknown item.");
  await removeWish(actor, id);
  updateTag(wishlistTag(actor.userId));
  refresh();
  return { ok: true, data: undefined };
}

export async function removeWishForBookAction(bookId: unknown): Promise<ActionResult> {
  const actor = await requireActor();
  if (!isId(bookId)) return fail("VALIDATION", "Unknown book.");
  await removeWishForBook(actor, bookId);
  updateTag(wishlistTag(actor.userId));
  refresh();
  return { ok: true, data: undefined };
}

// ─── Matches & notifications ────────────────────────────────────────────────

export async function dismissMatchAction(id: unknown): Promise<ActionResult> {
  const actor = await requireActor("/matches");
  if (!isId(id)) return fail("VALIDATION", "Unknown match.");
  await dismissDirectMatch(actor.userId, id);
  refresh();
  return { ok: true, data: undefined };
}

/** Marks one of your notifications read (called as you follow its link). */
export async function markNotificationReadAction(id: unknown) {
  const actor = await getActor();
  if (!actor || !isId(id)) return;
  await markRead(actor.userId, id);
}

/** "Show older" on the notifications page. */
export async function loadMoreNotificationsAction(cursor: unknown) {
  const actor = await getActor();
  if (!actor || typeof cursor !== "string" || cursor.length > 80)
    return { items: [], nextCursor: null };
  return notificationRows(actor.userId, cursor);
}

export async function markAllNotificationsReadAction() {
  const actor = await requireActor("/notifications");
  await markAllRead(actor.userId);
  refresh();
}
