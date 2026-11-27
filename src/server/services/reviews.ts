import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import { firstName, publicName } from "@/lib/format";
import { isUniqueViolation, ServiceError } from "./errors";
import { notify } from "./notifications";
import { audit, requireAdmin } from "./admin/core";

type ActorRef = { userId: string };
const EDIT_WINDOW_MS = 48 * 3_600_000;

/** Only participants of a COMPLETED exchange may review, once each, the *other* participant. */
async function eligibility(userId: string, exchangeId: string) {
  const ex = await db.exchange.findUnique({
    where: { id: exchangeId },
    select: {
      status: true,
      listing: { select: { title: true } },
      participants: { select: { userId: true } },
    },
  });
  const me = ex?.participants.find((p) => p.userId === userId);
  if (!ex || !me) throw new ServiceError("NOT_FOUND", "Exchange not found.");
  if (ex.status !== "COMPLETED")
    throw new ServiceError("INVALID_STATE", "You can review once the exchange is complete.");
  return {
    revieweeId: ex.participants.find((p) => p.userId !== userId)!.userId,
    title: ex.listing.title,
  };
}

export async function createReview(
  actor: ActorRef,
  input: { exchangeId: string; rating: number; body: string },
) {
  const { revieweeId, title } = await eligibility(actor.userId, input.exchangeId);
  try {
    return await db.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          exchangeId: input.exchangeId,
          reviewerId: actor.userId,
          revieweeId,
          rating: input.rating,
          body: input.body || null,
          editableUntil: new Date(Date.now() + EDIT_WINDOW_MS),
        },
        select: { id: true },
      });
      // Counters move in the same transaction as the review itself.
      await tx.userProfile.update({
        where: { userId: revieweeId },
        data: { ratingSum: { increment: input.rating }, ratingCount: { increment: 1 } },
      });
      const reviewer = await tx.user.findUniqueOrThrow({
        where: { id: actor.userId },
        select: { name: true },
      });
      const handle = (
        await tx.userProfile.findUnique({ where: { userId: revieweeId }, select: { handle: true } })
      )?.handle;
      await notify(
        [
          {
            userId: revieweeId,
            type: "NEW_REVIEW",
            title: `${firstName(reviewer.name)} left you a review`,
            body: `${"★".repeat(input.rating)}${"☆".repeat(5 - input.rating)} for ${title}`,
            href: handle ? `/u/${handle}#reviews` : "/notifications",
            dedupeKey: `review:${review.id}`,
          },
        ],
        tx,
      );
      return { ...review, revieweeId };
    });
  } catch (e) {
    if (isUniqueViolation(e))
      throw new ServiceError("DUPLICATE", "You’ve already reviewed this exchange.");
    throw e;
  }
}

/** Reviews can be edited for 48 hours, then they're locked. */
export async function updateReview(
  actor: ActorRef,
  input: { exchangeId: string; rating: number; body: string },
) {
  return db.$transaction(async (tx) => {
    const r = await tx.review.findUnique({
      where: { exchangeId_reviewerId: { exchangeId: input.exchangeId, reviewerId: actor.userId } },
      select: { id: true, rating: true, isHidden: true, editableUntil: true, revieweeId: true },
    });
    if (!r) throw new ServiceError("NOT_FOUND", "Review not found.");
    if (r.editableUntil.getTime() < Date.now())
      throw new ServiceError("INVALID_STATE", "Reviews can only be edited for 48 hours.");
    // Conditional on the old rating so concurrent edits can't double-count.
    const { count } = await tx.review.updateMany({
      where: { id: r.id, rating: r.rating },
      data: { rating: input.rating, body: input.body || null },
    });
    if (count !== 1)
      throw new ServiceError("INVALID_STATE", "This review just changed. Refresh and try again.");
    if (!r.isHidden && input.rating !== r.rating)
      await tx.userProfile.update({
        where: { userId: r.revieweeId },
        data: { ratingSum: { increment: input.rating - r.rating } },
      });
    return { id: r.id, revieweeId: r.revieweeId };
  });
}

export async function myReview(userId: string, exchangeId: string) {
  const r = await db.review.findUnique({
    where: { exchangeId_reviewerId: { exchangeId, reviewerId: userId } },
    select: { rating: true, body: true, editableUntil: true, isHidden: true },
  });
  return r
    ? {
        rating: r.rating,
        body: r.body ?? "",
        editable: r.editableUntil.getTime() > Date.now() && !r.isHidden,
        hidden: r.isHidden,
      }
    : null;
}

/** Public reviews about a reader (hidden ones excluded), newest first. */
export async function listReviewsFor(userId: string, limit = 20) {
  const rows = await db.review.findMany({
    where: { revieweeId: userId, isHidden: false },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      rating: true,
      body: true,
      createdAt: true,
      exchange: { select: { listing: { select: { title: true } } } },
      reviewer: { select: { name: true, profile: { select: { handle: true, avatarKey: true } } } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    rating: r.rating,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    book: r.exchange.listing.title,
    reviewer: {
      name: publicName(r.reviewer.name),
      handle: r.reviewer.profile?.handle ?? null,
      avatarUrl: r.reviewer.profile?.avatarKey ? storage.url(r.reviewer.profile.avatarKey) : null,
    },
  }));
}
export type PublicReview = Awaited<ReturnType<typeof listReviewsFor>>[number];

/** Admin: hide or restore a review; the reviewee's rating is adjusted exactly once. */
export async function adminSetReviewHidden(
  actor: ActorRef,
  reviewId: string,
  hidden: boolean,
  reason: string,
) {
  const { adminId } = await requireAdmin(actor);
  return db.$transaction(async (tx) => {
    const r = await tx.review.findUnique({
      where: { id: reviewId },
      select: { isHidden: true, rating: true, revieweeId: true },
    });
    if (!r) throw new ServiceError("NOT_FOUND", "Review not found.");
    const { count } = await tx.review.updateMany({
      where: { id: reviewId, isHidden: !hidden },
      data: { isHidden: hidden },
    });
    if (count === 0) return { changed: false, revieweeId: r.revieweeId }; // already in that state
    await tx.userProfile.update({
      where: { userId: r.revieweeId },
      data: hidden
        ? { ratingSum: { decrement: r.rating }, ratingCount: { decrement: 1 } }
        : { ratingSum: { increment: r.rating }, ratingCount: { increment: 1 } },
    });
    await audit(tx, {
      adminId,
      action: hidden ? "review.hide" : "review.unhide",
      targetType: "Review",
      targetId: reviewId,
      before: { isHidden: !hidden },
      after: { isHidden: hidden },
      reason,
    });
    return { changed: true, revieweeId: r.revieweeId };
  });
}

/** Cached public reviews; invalidated with the reviewee's user tag. */
export async function getPublicReviews(userId: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(`user:${userId}`);
  return listReviewsFor(userId);
}
