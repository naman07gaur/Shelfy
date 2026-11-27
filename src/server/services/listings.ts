import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import { LISTING_IMAGE_RULES } from "@/config/security";
import { authorKey, tidy, titleKey } from "@/server/domain/normalize";
import {
  isWithinBand,
  valuate,
  type Valuation,
  type ValuationRuleData,
} from "@/server/domain/valuation";
import type { ListingInput } from "@/lib/validation/listing";
import type { Prisma } from "@/generated/prisma/client";
import { ServiceError } from "./errors";
import {
  loadActiveValuationRule,
  loadCategoryFactors,
  loadPlatformConfig,
  loadValuationRule,
} from "./config";
import { processListingImage } from "./images";
import { onListingAvailable } from "./matching";
import { declineOpenForListing } from "./exchanges";

type ActorRef = { userId: string };

/** Statuses in which the owner may still edit, pause/resume or remove the listing. */
const OWNER_EDITABLE = ["AVAILABLE", "PAUSED"] as const;

export type ValuationSnapshot = {
  ruleVersion: number;
  mrpPaise: number;
  condition: ListingInput["condition"];
  categoryFactorPct: number;
  suggested: number;
  min: number;
  max: number;
  chosen: number;
};

const MRP_MESSAGES = {
  MRP_TOO_LOW: (r: ValuationRuleData) =>
    `The printed price must be at least ₹${r.mrpMinPaise / 100}.`,
  MRP_TOO_HIGH: (r: ValuationRuleData) =>
    `For prices above ₹${(r.mrpMaxPaise / 100).toLocaleString("en-IN")}, contact us before listing.`,
  MRP_NOT_INTEGER: () => "Use whole rupees, like 599.",
} as const;

async function requireActiveVerified(actor: ActorRef) {
  const user = await db.user.findUnique({
    where: { id: actor.userId },
    select: { status: true, emailVerified: true },
  });
  if (!user) throw new ServiceError("UNAUTHENTICATED", "Log in to continue.");
  if (user.status !== "ACTIVE") throw new ServiceError("SUSPENDED", "This account is suspended.");
  if (!user.emailVerified) throw new ServiceError("EMAIL_UNVERIFIED", "Confirm your email first.");
}

/** Server-side valuation. The client's number is only a *choice* inside this band. */
async function valuationFor(
  input: Pick<ListingInput, "mrpRupees" | "condition" | "categoryId" | "creditValue">,
  rule: ValuationRuleData,
): Promise<ValuationSnapshot> {
  const category = await db.bookCategory.findFirst({
    where: { id: input.categoryId, isActive: true },
    select: { id: true },
  });
  if (!category)
    throw new ServiceError("VALIDATION", "Choose a category.", {
      categoryId: "Choose a category.",
    });
  const categoryFactorPct = (await loadCategoryFactors())[category.id] ?? 100;

  const mrpPaise = input.mrpRupees * 100;
  const result = valuate(rule, { mrpPaise, condition: input.condition, categoryFactorPct });
  if (!result.ok) {
    const message = MRP_MESSAGES[result.error](rule);
    throw new ServiceError("VALIDATION", message, { mrpRupees: message });
  }
  return checkChosen(result.value, {
    mrpPaise,
    condition: input.condition,
    categoryFactorPct,
    chosen: input.creditValue,
  });
}

function checkChosen(
  v: Valuation,
  rest: Pick<ValuationSnapshot, "mrpPaise" | "condition" | "categoryFactorPct" | "chosen">,
): ValuationSnapshot {
  if (!isWithinBand(v, rest.chosen)) {
    throw new ServiceError(
      "OUT_OF_RANGE",
      `Choose a value between ${v.min} and ${v.max} credits.`,
      {
        creditValue: `Choose a value between ${v.min} and ${v.max} credits.`,
      },
    );
  }
  return { ...v, ...rest };
}

async function requireArea(areaId: string) {
  const area = await db.area.findFirst({
    where: { id: areaId, isActive: true, city: { isActive: true } },
    select: { id: true },
  });
  if (!area)
    throw new ServiceError("VALIDATION", "Choose a neighbourhood from the list.", {
      areaId: "Choose a neighbourhood from the list.",
    });
}

async function upsertBook(tx: Prisma.TransactionClient, title: string, author: string) {
  const keys = { titleKey: titleKey(title), authorKey: authorKey(author) };
  if (!keys.titleKey)
    throw new ServiceError("VALIDATION", "Add the title.", { title: "Add the title." });
  return tx.book.upsert({
    where: { titleKey_authorKey: keys },
    create: { ...keys, title, author },
    update: {},
    select: { id: true },
  });
}

// ─── Photos ──────────────────────────────────────────────────────────────────

/** Processes and stores a photo as *staged* (not yet part of any listing). */
export async function stageListingImage(actor: ActorRef, file: Buffer) {
  await requireActiveVerified(actor);
  const config = await loadPlatformConfig();
  const staged = await db.bookImage.count({ where: { ownerId: actor.userId, listingId: null } });
  if (staged >= LISTING_IMAGE_RULES.maxStagedPerUser)
    throw new ServiceError("RATE_LIMITED", "Too many unsaved photos. Publish or start over first.");

  const img = await processListingImage(file, config["listing.maxPhotoBytes"]);
  const base = `listings/${actor.userId.toLowerCase()}/${randomBytes(9).toString("hex")}`;
  const keys = {
    keyLarge: `${base}-l.webp`,
    keyMedium: `${base}-m.webp`,
    keyThumb: `${base}-t.webp`,
  };
  await Promise.all([
    storage.put(keys.keyLarge, img.large, "image/webp"),
    storage.put(keys.keyMedium, img.medium, "image/webp"),
    storage.put(keys.keyThumb, img.thumb, "image/webp"),
  ]);
  const row = await db.bookImage.create({
    data: {
      ownerId: actor.userId,
      ...keys,
      width: img.width,
      height: img.height,
      blurDataUrl: img.blurDataUrl,
    },
    select: { id: true },
  });
  return { id: row.id, url: storage.url(keys.keyMedium), width: img.width, height: img.height };
}

async function deleteImageFiles(
  images: { keyLarge: string; keyMedium: string; keyThumb: string }[],
) {
  await Promise.all(
    images
      .flatMap((i) => [i.keyLarge, i.keyMedium, i.keyThumb])
      .map((k) => storage.delete(k).catch(() => {})),
  );
}

/** Which of these staged photo ids still exist for this user (drafts can outlive cleanup). */
export async function filterLiveStagedImages(actor: ActorRef, ids: string[]) {
  const rows = await db.bookImage.findMany({
    where: { id: { in: ids.slice(0, 32) }, ownerId: actor.userId, listingId: null },
    select: { id: true, keyMedium: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids
    .filter((id) => byId.has(id))
    .map((id) => ({ id, url: storage.url(byId.get(id)!.keyMedium) }));
}

/** Deletes staged photos older than the TTL (called by the cleanup cron). */
export async function cleanupStagedImages(now = new Date()) {
  const cutoff = new Date(now.getTime() - LISTING_IMAGE_RULES.stagedTtlHours * 3_600_000);
  const stale = await db.bookImage.findMany({
    where: { listingId: null, createdAt: { lt: cutoff } },
    select: { id: true, keyLarge: true, keyMedium: true, keyThumb: true },
    take: 500,
  });
  if (!stale.length) return 0;
  await db.bookImage.deleteMany({ where: { id: { in: stale.map((s) => s.id) }, listingId: null } });
  await deleteImageFiles(stale);
  return stale.length;
}

/**
 * Attaches photos in the given order (0 = cover). Every id must be the actor's own and
 * either staged or already on this listing. Photos dropped from the list are deleted.
 */
async function attachImages(
  tx: Prisma.TransactionClient,
  actor: ActorRef,
  listingId: string,
  imageIds: string[],
  maxPhotos: number,
) {
  if (imageIds.length > maxPhotos)
    throw new ServiceError("VALIDATION", `Use up to ${maxPhotos} photos.`, {
      imageIds: `Use up to ${maxPhotos} photos.`,
    });
  const usable = await tx.bookImage.findMany({
    where: {
      id: { in: imageIds },
      ownerId: actor.userId,
      OR: [{ listingId: null }, { listingId }],
    },
    select: { id: true },
  });
  if (usable.length !== imageIds.length)
    throw new ServiceError("VALIDATION", "Some photos have expired. Add them again.", {
      imageIds: "Some photos have expired. Add them again.",
    });

  const dropped = await tx.bookImage.findMany({
    where: { listingId, id: { notIn: imageIds } },
    select: { id: true, keyLarge: true, keyMedium: true, keyThumb: true },
  });
  if (dropped.length)
    await tx.bookImage.deleteMany({ where: { id: { in: dropped.map((d) => d.id) } } });

  // Clear positions first so re-ordering never trips the (listingId, position) unique index.
  await tx.bookImage.updateMany({
    where: { listingId },
    data: { position: null, listingId: null },
  });
  for (const [position, id] of imageIds.entries()) {
    await tx.bookImage.update({ where: { id }, data: { listingId, position } });
  }
  return dropped;
}

// ─── Create / update ─────────────────────────────────────────────────────────

export async function createListing(actor: ActorRef, input: ListingInput) {
  await requireActiveVerified(actor);
  const [rule, config] = await Promise.all([loadActiveValuationRule(), loadPlatformConfig()]);
  const snapshot = await valuationFor(input, rule);
  await requireArea(input.areaId);
  const title = tidy(input.title);
  const author = tidy(input.author);

  const created = await db.$transaction(async (tx) => {
    const book = await upsertBook(tx, title, author);
    const listing = await tx.bookListing.create({
      data: {
        ownerId: actor.userId,
        bookId: book.id,
        categoryId: input.categoryId,
        areaId: input.areaId,
        title,
        author,
        description: input.description,
        mrpPaise: snapshot.mrpPaise,
        edition: input.edition || null,
        publicationYear: input.publicationYear,
        condition: input.condition,
        creditValue: snapshot.chosen,
        valuationRuleVersion: snapshot.ruleVersion,
        valuationSnapshot: snapshot,
        allowsMeetup: input.allowsMeetup,
        allowsShipping: input.allowsShipping,
      },
      select: { id: true },
    });
    await attachImages(tx, actor, listing.id, input.imageIds, config["listing.maxPhotos"]);
    return listing;
  });
  // After commit: wishlist alerts and direct matches (best effort, de-duplicated).
  await onListingAvailable(created.id);
  return created;
}

export async function updateListing(actor: ActorRef, listingId: string, input: ListingInput) {
  await requireActiveVerified(actor);
  const existing = await db.bookListing.findUnique({
    where: { id: listingId },
    select: { ownerId: true, status: true, valuationSnapshot: true },
  });
  if (!existing || existing.ownerId !== actor.userId)
    throw new ServiceError("NOT_FOUND", "Listing not found.");
  if (!(OWNER_EDITABLE as readonly string[]).includes(existing.status))
    throw new ServiceError("INVALID_STATE", "This listing can’t be edited right now.");

  // Same price inputs → keep the band the listing was valued under; otherwise revalue
  // with today's active rule (PRODUCT_SPEC §4.2).
  const prev = existing.valuationSnapshot as ValuationSnapshot;
  const categoryFactorPct = (await loadCategoryFactors())[input.categoryId] ?? 100;
  const unchanged =
    prev.mrpPaise === input.mrpRupees * 100 &&
    prev.condition === input.condition &&
    prev.categoryFactorPct === categoryFactorPct;
  const snapshot = unchanged
    ? (await loadValuationRule(prev.ruleVersion),
      checkChosen(prev, { ...prev, chosen: input.creditValue }))
    : await valuationFor(input, await loadActiveValuationRule());
  await requireArea(input.areaId);
  const config = await loadPlatformConfig();
  const title = tidy(input.title);
  const author = tidy(input.author);

  const dropped = await db.$transaction(async (tx) => {
    const book = await upsertBook(tx, title, author);
    // Conditional update: loses cleanly to a concurrent reservation or removal.
    const { count } = await tx.bookListing.updateMany({
      where: { id: listingId, ownerId: actor.userId, status: { in: [...OWNER_EDITABLE] } },
      data: {
        bookId: book.id,
        categoryId: input.categoryId,
        areaId: input.areaId,
        title,
        author,
        description: input.description,
        mrpPaise: snapshot.mrpPaise,
        edition: input.edition || null,
        publicationYear: input.publicationYear,
        condition: input.condition,
        creditValue: snapshot.chosen,
        valuationRuleVersion: snapshot.ruleVersion,
        valuationSnapshot: snapshot,
        allowsMeetup: input.allowsMeetup,
        allowsShipping: input.allowsShipping,
      },
    });
    if (count === 0)
      throw new ServiceError("INVALID_STATE", "This listing can’t be edited right now.");
    return attachImages(tx, actor, listingId, input.imageIds, config["listing.maxPhotos"]);
  });
  await deleteImageFiles(dropped);
  await onListingAvailable(listingId); // a new title/author may match new wishes
  return { id: listingId };
}

// ─── Status changes ──────────────────────────────────────────────────────────

async function transition(
  actor: ActorRef,
  listingId: string,
  from: readonly ("AVAILABLE" | "PAUSED")[],
  to: "AVAILABLE" | "PAUSED" | "REMOVED",
) {
  const changed = await db.$transaction(async (tx) => {
    const { count } = await tx.bookListing.updateMany({
      where: { id: listingId, ownerId: actor.userId, status: { in: [...from] } },
      data: { status: to },
    });
    // Paused or removed books can't be handed over: close any open requests on them.
    if (count === 1 && to !== "AVAILABLE")
      await declineOpenForListing(
        tx,
        listingId,
        to === "PAUSED" ? "The owner paused this listing." : "The owner removed this listing.",
      );
    return count === 1;
  });
  if (changed) return;
  const exists = await db.bookListing.findFirst({
    where: { id: listingId, ownerId: actor.userId },
    select: { status: true },
  });
  if (!exists) throw new ServiceError("NOT_FOUND", "Listing not found.");
  if (exists.status === to) return; // idempotent
  throw new ServiceError("INVALID_STATE", "This listing can’t be changed right now.");
}

export const pauseListing = (a: ActorRef, id: string) => transition(a, id, ["AVAILABLE"], "PAUSED");
export const resumeListing = (a: ActorRef, id: string) =>
  transition(a, id, ["PAUSED"], "AVAILABLE");
/** Soft delete. Not allowed while reserved; open requests are declined and credits released. */
export const removeListing = (a: ActorRef, id: string) =>
  transition(a, id, OWNER_EDITABLE, "REMOVED");
