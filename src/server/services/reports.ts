import "server-only";
import type { ReportStatus } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import type { ReportInput } from "@/lib/validation/trust";
import { isUniqueViolation, ServiceError } from "./errors";
import { audit, requireAdmin } from "./admin/core";

type ActorRef = { userId: string };

/** Files a report. Repeating an open report on the same target is a no-op. */
export async function createReport(actor: ActorRef, input: ReportInput) {
  const me = await db.user.findUnique({
    where: { id: actor.userId },
    select: { status: true, emailVerified: true },
  });
  if (me?.status !== "ACTIVE" || !me.emailVerified)
    throw new ServiceError("FORBIDDEN", "Confirm your email to report.");

  const target: {
    targetListingId?: string;
    targetUserId?: string;
    targetMessageId?: string;
    targetReviewId?: string;
    exchangeId?: string;
  } = {};
  switch (input.type) {
    case "LISTING": {
      const l = await db.bookListing.findUnique({
        where: { id: input.targetId },
        select: { ownerId: true },
      });
      if (!l) throw new ServiceError("NOT_FOUND", "Listing not found.");
      if (l.ownerId === actor.userId)
        throw new ServiceError("FORBIDDEN", "You can’t report your own listing.");
      Object.assign(target, { targetListingId: input.targetId, targetUserId: l.ownerId });
      break;
    }
    case "USER": {
      if (input.targetId === actor.userId)
        throw new ServiceError("FORBIDDEN", "You can’t report yourself.");
      if (!(await db.user.findUnique({ where: { id: input.targetId }, select: { id: true } })))
        throw new ServiceError("NOT_FOUND", "Reader not found.");
      target.targetUserId = input.targetId;
      break;
    }
    case "MESSAGE": {
      // Only someone in the conversation can report a message in it.
      const m = await db.message.findUnique({
        where: { id: input.targetId },
        select: {
          senderId: true,
          exchangeId: true,
          exchange: { select: { participants: { select: { userId: true } } } },
        },
      });
      if (!m || !m.exchange.participants.some((p) => p.userId === actor.userId))
        throw new ServiceError("NOT_FOUND", "Message not found.");
      if (!m.senderId || m.senderId === actor.userId)
        throw new ServiceError("FORBIDDEN", "You can only report the other reader’s messages.");
      Object.assign(target, {
        targetMessageId: input.targetId,
        targetUserId: m.senderId,
        exchangeId: m.exchangeId,
      });
      break;
    }
    case "REVIEW": {
      const r = await db.review.findUnique({
        where: { id: input.targetId },
        select: { reviewerId: true, isHidden: true },
      });
      if (!r || r.isHidden) throw new ServiceError("NOT_FOUND", "Review not found.");
      if (r.reviewerId === actor.userId)
        throw new ServiceError("FORBIDDEN", "You can’t report your own review.");
      Object.assign(target, { targetReviewId: input.targetId, targetUserId: r.reviewerId });
      break;
    }
  }
  try {
    return await db.report.create({
      data: {
        type: input.type,
        reporterId: actor.userId,
        reason: input.reason,
        details: input.details || null,
        ...target,
      },
      select: { id: true },
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { id: null }; // already reported and still open
    throw e;
  }
}

// ─── Admin ──────────────────────────────────────────────────────────────────

export async function adminListReports(actor: ActorRef, status: ReportStatus | "ALL" = "OPEN") {
  await requireAdmin(actor);
  return db.report.findMany({
    where: status === "ALL" ? {} : { status },
    orderBy: { createdAt: status === "OPEN" ? "asc" : "desc" },
    take: 100,
    select: {
      id: true,
      type: true,
      reason: true,
      details: true,
      status: true,
      resolution: true,
      createdAt: true,
      exchangeId: true,
      reporter: { select: { id: true, name: true, email: true } },
      targetUser: { select: { id: true, name: true, email: true, status: true } },
      targetListing: { select: { id: true, title: true, status: true } },
      targetMessage: { select: { body: true } },
      targetReview: { select: { id: true, rating: true, body: true, isHidden: true } },
      exchange: { select: { publicRef: true, status: true } },
    },
  });
}

export async function adminCloseReport(
  actor: ActorRef,
  reportId: string,
  outcome: "RESOLVED" | "DISMISSED",
  resolution: string,
) {
  const { adminId } = await requireAdmin(actor);
  return db.$transaction(async (tx) => {
    const { count } = await tx.report.updateMany({
      where: { id: reportId, status: { in: ["OPEN", "IN_REVIEW"] } },
      data: { status: outcome, resolution, resolvedById: adminId, resolvedAt: new Date() },
    });
    if (count !== 1) throw new ServiceError("INVALID_STATE", "This report is already closed.");
    await audit(tx, {
      adminId,
      action: `report.${outcome.toLowerCase()}`,
      targetType: "Report",
      targetId: reportId,
      after: { status: outcome },
      reason: resolution,
    });
  });
}
