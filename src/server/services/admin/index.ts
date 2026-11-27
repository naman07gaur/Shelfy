import "server-only";
import { randomUUID } from "node:crypto";
import type { ExchangeStatus, ListingStatus } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import { PLATFORM_CONFIG_DEFAULTS, type PlatformConfigKey } from "@/config/platform-config";
import { CONDITION_KEYS } from "@/server/domain/valuation";
import { ServiceError } from "../errors";
import { declineOpenForListing } from "../exchanges";
import { adminAdjust } from "../wallet";
import { audit, requireAdmin } from "./core";

type ActorRef = { userId: string };

// ─── Overview ───────────────────────────────────────────────────────────────

export async function adminOverview(actor: ActorRef) {
  await requireAdmin(actor);
  const [users, suspended, listings, openReports, disputes, active, completed, credits] =
    await Promise.all([
      db.user.count(),
      db.user.count({ where: { status: "SUSPENDED" } }),
      db.bookListing.count({ where: { status: "AVAILABLE" } }),
      db.report.count({
        where: { status: { in: ["OPEN", "IN_REVIEW"] }, type: { not: "DISPUTE" } },
      }),
      db.exchange.count({ where: { status: "DISPUTED" } }),
      db.exchange.count({
        where: {
          status: { in: ["REQUESTED", "PROPOSED", "ACCEPTED", "READY", "AWAITING_CONFIRMATION"] },
        },
      }),
      db.exchange.count({ where: { status: "COMPLETED" } }),
      db.wallet.aggregate({ _sum: { available: true, reserved: true } }),
    ]);
  return {
    users,
    suspended,
    listings,
    openReports,
    disputes,
    active,
    completed,
    creditsInCirculation: (credits._sum.available ?? 0) + (credits._sum.reserved ?? 0),
  };
}

// ─── Users ──────────────────────────────────────────────────────────────────

export async function adminListUsers(actor: ActorRef, q = "", status?: "ACTIVE" | "SUSPENDED") {
  await requireAdmin(actor);
  const term = q.trim().slice(0, 100);
  return db.user.findMany({
    where: {
      ...(status && { status }),
      ...(term && {
        OR: [
          { email: { contains: term.toLowerCase() } },
          { name: { contains: term, mode: "insensitive" } },
          { profile: { handle: { contains: term.toLowerCase() } } },
        ],
      }),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      emailVerified: true,
      createdAt: true,
      profile: {
        select: {
          handle: true,
          completedExchangeCount: true,
          cancellationCount: true,
          ratingSum: true,
          ratingCount: true,
        },
      },
      wallet: { select: { available: true, reserved: true } },
      _count: { select: { listings: true, reportsAgainst: true } },
    },
  });
}

export async function adminGetUser(actor: ActorRef, userId: string) {
  await requireAdmin(actor);
  const u = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      suspendedReason: true,
      emailVerified: true,
      createdAt: true,
      profile: {
        select: {
          handle: true,
          completedExchangeCount: true,
          cancellationCount: true,
          ratingSum: true,
          ratingCount: true,
        },
      },
      wallet: { select: { available: true, reserved: true, totalEarned: true, totalSpent: true } },
    },
  });
  if (!u) throw new ServiceError("NOT_FOUND", "User not found.");
  const [transactions, listings, reports] = await Promise.all([
    db.walletTransaction.findMany({
      where: { walletUserId: userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 30,
      select: {
        id: true,
        type: true,
        availableDelta: true,
        reservedDelta: true,
        availableAfter: true,
        reservedAfter: true,
        description: true,
        idempotencyKey: true,
        createdAt: true,
      },
    }),
    db.bookListing.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, title: true, status: true, creditValue: true },
    }),
    db.report.findMany({
      where: { targetUserId: userId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, type: true, reason: true, status: true, createdAt: true },
    }),
  ]);
  return { ...u, transactions, listings, reports };
}

export async function adminSetUserStatus(
  actor: ActorRef,
  userId: string,
  suspend: boolean,
  reason: string,
) {
  const { adminId } = await requireAdmin(actor);
  if (userId === adminId) throw new ServiceError("FORBIDDEN", "You can’t suspend yourself.");
  return db.$transaction(async (tx) => {
    const before = await tx.user.findUnique({
      where: { id: userId },
      select: { status: true, role: true },
    });
    if (!before) throw new ServiceError("NOT_FOUND", "User not found.");
    if (before.role === "ADMIN" && suspend)
      throw new ServiceError("FORBIDDEN", "Remove admin access before suspending an admin.");
    await tx.user.update({
      where: { id: userId },
      data: { status: suspend ? "SUSPENDED" : "ACTIVE", suspendedReason: suspend ? reason : null },
    });
    // Suspension signs them out everywhere immediately.
    if (suspend) await tx.session.deleteMany({ where: { userId } });
    await audit(tx, {
      adminId,
      action: suspend ? "user.suspend" : "user.unsuspend",
      targetType: "User",
      targetId: userId,
      before: { status: before.status },
      after: { status: suspend ? "SUSPENDED" : "ACTIVE" },
      reason,
    });
  });
}

// ─── Listings ───────────────────────────────────────────────────────────────

export async function adminListListings(actor: ActorRef, status?: ListingStatus, q = "") {
  await requireAdmin(actor);
  const term = q.trim().slice(0, 100);
  return db.bookListing.findMany({
    where: {
      ...(status && { status }),
      ...(term && {
        OR: [
          { title: { contains: term, mode: "insensitive" } },
          { author: { contains: term, mode: "insensitive" } },
        ],
      }),
    },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: {
      id: true,
      title: true,
      author: true,
      status: true,
      creditValue: true,
      mrpPaise: true,
      featuredAt: true,
      moderationNote: true,
      createdAt: true,
      owner: { select: { id: true, name: true, email: true } },
      _count: { select: { reports: true } },
    },
  });
}

export type ModerationAction = "hide" | "unhide" | "reject" | "remove" | "feature" | "unfeature";

const MODERATION: Record<
  Exclude<ModerationAction, "feature" | "unfeature">,
  { from: ListingStatus[]; to: ListingStatus }
> = {
  hide: { from: ["AVAILABLE", "PAUSED"], to: "HIDDEN" },
  unhide: { from: ["HIDDEN", "REJECTED"], to: "AVAILABLE" },
  reject: { from: ["AVAILABLE", "PAUSED", "HIDDEN"], to: "REJECTED" },
  remove: { from: ["AVAILABLE", "PAUSED", "HIDDEN", "REJECTED"], to: "REMOVED" },
};

/** Reserved or exchanged books can't be moderated directly; resolve the exchange first. */
export async function adminModerateListing(
  actor: ActorRef,
  listingId: string,
  action: ModerationAction,
  reason: string,
) {
  const { adminId } = await requireAdmin(actor);
  return db.$transaction(async (tx) => {
    const before = await tx.bookListing.findUnique({
      where: { id: listingId },
      select: { status: true, featuredAt: true },
    });
    if (!before) throw new ServiceError("NOT_FOUND", "Listing not found.");
    if (action === "feature" || action === "unfeature") {
      if (action === "feature" && before.status !== "AVAILABLE")
        throw new ServiceError("INVALID_STATE", "Only available books can be featured.");
      await tx.bookListing.update({
        where: { id: listingId },
        data: { featuredAt: action === "feature" ? new Date() : null },
      });
    } else {
      const rule = MODERATION[action];
      const { count } = await tx.bookListing.updateMany({
        where: { id: listingId, status: { in: rule.from } },
        data: {
          status: rule.to,
          moderationNote: action === "unhide" ? null : reason,
          ...(rule.to !== "AVAILABLE" && { featuredAt: null }),
        },
      });
      if (count !== 1)
        throw new ServiceError(
          "INVALID_STATE",
          `Can’t ${action} a listing that is ${before.status.toLowerCase()}.`,
        );
      if (rule.to !== "AVAILABLE")
        await declineOpenForListing(
          tx,
          listingId,
          "This listing was taken down by Shelfy’s moderators.",
        );
    }
    await audit(tx, {
      adminId,
      action: `listing.${action}`,
      targetType: "BookListing",
      targetId: listingId,
      before: { status: before.status, featured: Boolean(before.featuredAt) },
      after: { action },
      reason,
    });
  });
}

// ─── Exchanges & ledger ─────────────────────────────────────────────────────

export async function adminListExchanges(actor: ActorRef, status?: ExchangeStatus) {
  await requireAdmin(actor);
  return db.exchange.findMany({
    where: status ? { status } : {},
    orderBy: { updatedAt: "desc" },
    take: 60,
    select: {
      id: true,
      publicRef: true,
      type: true,
      status: true,
      creditAmount: true,
      disputeReason: true,
      disputedAt: true,
      updatedAt: true,
      listing: { select: { title: true } },
      offeredListing: { select: { title: true } },
      participants: {
        select: {
          role: true,
          confirmedAt: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
      events: {
        orderBy: { createdAt: "asc" },
        select: { type: true, note: true, createdAt: true },
      },
    },
  });
}

export async function adminListTransactions(actor: ActorRef, userQuery = "") {
  await requireAdmin(actor);
  const term = userQuery.trim().toLowerCase().slice(0, 100);
  return db.walletTransaction.findMany({
    where: term
      ? {
          wallet: {
            user: {
              OR: [{ email: { contains: term } }, { profile: { handle: { contains: term } } }],
            },
          },
        }
      : {},
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: {
      id: true,
      type: true,
      availableDelta: true,
      reservedDelta: true,
      availableAfter: true,
      reservedAfter: true,
      description: true,
      idempotencyKey: true,
      exchangeId: true,
      auditLogId: true,
      createdAt: true,
      wallet: { select: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
}

/** Adds or removes credits. Can't drive a balance below zero (the ledger CHECK refuses). */
export async function adminAdjustWallet(
  actor: ActorRef,
  userId: string,
  delta: number,
  reason: string,
) {
  const { adminId } = await requireAdmin(actor);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100_000)
    throw new ServiceError("VALIDATION", "Enter a whole number of credits (not zero).", {
      delta: "Enter a whole number, e.g. 50 or -20.",
    });
  return db.$transaction(async (tx) => {
    const before = await tx.wallet.findUnique({ where: { userId }, select: { available: true } });
    if (!before) throw new ServiceError("NOT_FOUND", "Wallet not found.");
    const log = await audit(tx, {
      adminId,
      action: "wallet.adjust",
      targetType: "User",
      targetId: userId,
      before: { available: before.available },
      after: { available: before.available + delta, delta },
      reason,
    });
    await adminAdjust(
      userId,
      delta,
      `admin:${log.id}`,
      `Adjustment by Shelfy: ${reason}`,
      log.id,
      tx,
    );
  });
}

// ─── Configuration ──────────────────────────────────────────────────────────

/** Allowed ranges for admin-editable settings. */
export const CONFIG_LIMITS: Record<PlatformConfigKey, { min: number; max: number; label: string }> =
  {
    "listing.maxPhotos": { min: 1, max: 20, label: "Photos per listing" },
    "listing.maxPhotoBytes": { min: 1_048_576, max: 20_971_520, label: "Max photo size (bytes)" },
    "wallet.starterCredits": { min: 0, max: 2000, label: "Starter credits (0 = off)" },
    "exchange.requestExpiryDays": { min: 1, max: 30, label: "Days to answer a request" },
    "exchange.autoCompleteDays": { min: 2, max: 30, label: "Days before auto-complete" },
  };

export async function adminGetConfig(actor: ActorRef) {
  await requireAdmin(actor);
  const rows = await db.platformConfig.findMany();
  return (Object.keys(PLATFORM_CONFIG_DEFAULTS) as PlatformConfigKey[]).map((key) => ({
    key,
    ...CONFIG_LIMITS[key],
    value:
      (rows.find((r) => r.key === key)?.value as number | undefined) ??
      PLATFORM_CONFIG_DEFAULTS[key],
  }));
}

export async function adminUpdateConfig(
  actor: ActorRef,
  key: string,
  value: number,
  reason: string,
) {
  const { adminId } = await requireAdmin(actor);
  const limits = CONFIG_LIMITS[key as PlatformConfigKey];
  if (!limits) throw new ServiceError("VALIDATION", "Unknown setting.");
  if (!Number.isInteger(value) || value < limits.min || value > limits.max)
    throw new ServiceError(
      "VALIDATION",
      `Use a whole number from ${limits.min} to ${limits.max}.`,
      { value: `${limits.min}–${limits.max}` },
    );
  await db.$transaction(async (tx) => {
    const before = await tx.platformConfig.findUnique({ where: { key } });
    await tx.platformConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
    await audit(tx, {
      adminId,
      action: "config.update",
      targetType: "PlatformConfig",
      targetId: key,
      before: { value: (before?.value as number | undefined) ?? null },
      after: { value },
      reason,
    });
  });
}

// ─── Valuation rules ────────────────────────────────────────────────────────

export async function adminListValuationRules(actor: ActorRef) {
  await requireAdmin(actor);
  return db.valuationRule.findMany({
    orderBy: { version: "desc" },
    include: { _count: { select: { listings: true } } },
  });
}

export type ValuationRuleInput = {
  baseFactorPct: number;
  conditionFactorsPct: Record<(typeof CONDITION_KEYS)[number], number>;
  adjustPercent: number;
  roundTo: number;
  minValue: number;
  mrpMinPaise: number;
  mrpMaxPaise: number;
};

/** Creates a new version and makes it the only active one. Old versions stay for history. */
export async function adminCreateValuationRule(
  actor: ActorRef,
  input: ValuationRuleInput,
  reason: string,
) {
  const { adminId } = await requireAdmin(actor);
  const c = input.conditionFactorsPct;
  const ints = [
    input.baseFactorPct,
    input.adjustPercent,
    input.roundTo,
    input.minValue,
    input.mrpMinPaise,
    input.mrpMaxPaise,
    ...CONDITION_KEYS.map((k) => c[k]),
  ];
  if (!ints.every(Number.isInteger))
    throw new ServiceError("VALIDATION", "Use whole numbers only.");
  if (input.baseFactorPct < 10 || input.baseFactorPct > 300)
    throw new ServiceError("VALIDATION", "Base factor must be 10–300%.");
  if (CONDITION_KEYS.some((k) => c[k] < 1 || c[k] > 100))
    throw new ServiceError("VALIDATION", "Condition factors must be 1–100%.");
  if (CONDITION_KEYS.some((k, i) => i > 0 && c[k] > c[CONDITION_KEYS[i - 1]!]))
    throw new ServiceError(
      "VALIDATION",
      "Better condition must never be worth less (Like New ≥ Very Good ≥ … ≥ Poor).",
    );
  if (input.adjustPercent < 0 || input.adjustPercent > 50)
    throw new ServiceError("VALIDATION", "Allowed adjustment must be 0–50%.");
  if (input.roundTo < 1 || input.roundTo > 100 || input.minValue < 1 || input.minValue > 1000)
    throw new ServiceError("VALIDATION", "Check rounding (1–100) and minimum value (1–1000).");
  if (
    input.mrpMinPaise < 100 ||
    input.mrpMaxPaise <= input.mrpMinPaise ||
    input.mrpMaxPaise > 10_000_000
  )
    throw new ServiceError("VALIDATION", "Check the MRP range.");

  return db.$transaction(async (tx) => {
    const current = await tx.valuationRule.findFirst({ where: { isActive: true } });
    const version =
      ((await tx.valuationRule.aggregate({ _max: { version: true } }))._max.version ?? 0) + 1;
    await tx.valuationRule.updateMany({ where: { isActive: true }, data: { isActive: false } });
    // Copy fields explicitly: callers can't smuggle in a version, isActive, etc.
    const fields = {
      baseFactorPct: input.baseFactorPct,
      conditionFactorsPct: Object.fromEntries(CONDITION_KEYS.map((k) => [k, c[k]])),
      adjustPercent: input.adjustPercent,
      roundTo: input.roundTo,
      minValue: input.minValue,
      mrpMinPaise: input.mrpMinPaise,
      mrpMaxPaise: input.mrpMaxPaise,
    };
    await tx.valuationRule.create({
      data: { version, ...fields, isActive: true, createdById: adminId },
    });
    await audit(tx, {
      adminId,
      action: "valuation.create",
      targetType: "ValuationRule",
      targetId: String(version),
      before: current ? { version: current.version } : null,
      after: { version, ...fields },
      reason,
    });
    return { version };
  });
}

// ─── Categories & credit packages ───────────────────────────────────────────

export async function adminListCategories(actor: ActorRef) {
  await requireAdmin(actor);
  return db.bookCategory.findMany({
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { listings: true } } },
  });
}

export async function adminUpsertCategory(
  actor: ActorRef,
  input: {
    id?: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    valuationFactor: number | null;
  },
  reason: string,
) {
  const { adminId } = await requireAdmin(actor);
  const name = input.name.trim();
  if (name.length < 2 || name.length > 40)
    throw new ServiceError("VALIDATION", "Name must be 2–40 characters.");
  if (
    input.valuationFactor != null &&
    (input.valuationFactor < 0.5 ||
      input.valuationFactor > 2 ||
      Math.round(input.valuationFactor * 100) !== input.valuationFactor * 100)
  )
    throw new ServiceError(
      "VALIDATION",
      "Category factor must be 0.50–2.00 (two decimals), or empty for 1.00.",
    );
  return db.$transaction(async (tx) => {
    const before = input.id ? await tx.bookCategory.findUnique({ where: { id: input.id } }) : null;
    const data = {
      name,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      valuationFactor: input.valuationFactor,
    };
    const row = input.id
      ? await tx.bookCategory.update({ where: { id: input.id }, data })
      : await tx.bookCategory.create({
          data: {
            ...data,
            slug:
              name
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/(^-|-$)/g, "") || `c-${randomUUID().slice(0, 6)}`,
          },
        });
    await audit(tx, {
      adminId,
      action: input.id ? "category.update" : "category.create",
      targetType: "BookCategory",
      targetId: row.id,
      before: before
        ? {
            name: before.name,
            isActive: before.isActive,
            valuationFactor: before.valuationFactor?.toString() ?? null,
          }
        : null,
      after: { ...data, valuationFactor: data.valuationFactor },
      reason,
    });
    return row;
  });
}

export async function adminListCreditPackages(actor: ActorRef) {
  await requireAdmin(actor);
  return db.creditPackage.findMany({ orderBy: { sortOrder: "asc" } });
}

export async function adminUpsertCreditPackage(
  actor: ActorRef,
  input: { id?: string; pricePaise: number; credits: number; isActive: boolean; sortOrder: number },
  reason: string,
) {
  const { adminId } = await requireAdmin(actor);
  if (
    ![input.pricePaise, input.credits, input.sortOrder].every(Number.isInteger) ||
    input.pricePaise < 100 ||
    input.credits < 1
  )
    throw new ServiceError(
      "VALIDATION",
      "Use whole numbers: price at least ₹1, at least 1 credit.",
    );
  return db.$transaction(async (tx) => {
    const { id, ...data } = input;
    const row = id
      ? await tx.creditPackage.update({ where: { id }, data })
      : await tx.creditPackage.create({ data });
    await audit(tx, {
      adminId,
      action: id ? "package.update" : "package.create",
      targetType: "CreditPackage",
      targetId: row.id,
      after: data,
      reason,
    });
    return row;
  });
}

// ─── Audit log ──────────────────────────────────────────────────────────────

export async function adminListAuditLog(actor: ActorRef, filter: { targetId?: string } = {}) {
  await requireAdmin(actor);
  return db.adminAuditLog.findMany({
    where: filter.targetId ? { targetId: filter.targetId } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      action: true,
      targetType: true,
      targetId: true,
      before: true,
      after: true,
      reason: true,
      createdAt: true,
      admin: { select: { name: true, email: true } },
    },
  });
}
