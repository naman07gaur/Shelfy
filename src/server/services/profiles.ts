import "server-only";
import { randomBytes } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import { handleCandidates } from "@/server/domain/handle";
import { publicName } from "@/lib/format";
import type { ProfileUpdateInput } from "@/lib/validation/profile";
import { isUniqueViolation, ServiceError } from "./errors";
import { validateLocation } from "./locations";

type ActorRef = { userId: string };

/** Cache tag covering everything shown about one user. Invalidate after any profile change. */
export const userTag = (userId: string) => `user:${userId}`;
export const handleTag = (handle: string) => `handle:${handle}`;

const randomSuffix = () => randomBytes(3).readUIntBE(0, 3).toString(36).padStart(4, "0").slice(-4);

/**
 * Creates the (empty) wallet and the profile row with a unique handle.
 * Called from Better Auth's user-create hook.
 * Retries on handle collisions; idempotent if the profile already exists.
 */
export async function createProfileForUser(userId: string, name: string) {
  await db.$executeRaw`INSERT INTO "Wallet" ("userId") VALUES (${userId}) ON CONFLICT DO NOTHING`;
  const existing = await db.userProfile.findUnique({ where: { userId }, select: { handle: true } });
  if (existing) return existing.handle;
  for (const handle of handleCandidates(name, randomSuffix, 8)) {
    try {
      await db.userProfile.create({ data: { userId, handle } });
      return handle;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      const raced = await db.userProfile.findUnique({
        where: { userId },
        select: { handle: true },
      });
      if (raced) return raced.handle;
    }
  }
  // Practically unreachable (8 attempts at ~1.6M combinations each).
  const handle = `reader-${randomBytes(6).toString("hex")}`;
  await db.userProfile.create({ data: { userId, handle } });
  return handle;
}

/** Sets the city chosen at signup. No-op if the user/profile doesn't exist (e.g. duplicate signup). */
export async function setSignupCity(userId: string, cityId: string) {
  await db.userProfile.updateMany({ where: { userId, cityId: null }, data: { cityId } });
}

async function replaceGenres(
  tx: Pick<typeof db, "userGenre" | "bookCategory">,
  userId: string,
  genreIds: string[],
) {
  const unique = [...new Set(genreIds)];
  const valid = unique.length
    ? await tx.bookCategory.findMany({
        where: { id: { in: unique }, isActive: true },
        select: { id: true },
      })
    : [];
  if (valid.length !== unique.length)
    throw new ServiceError("VALIDATION", "Pick genres from the list.", {
      genreIds: "Pick genres from the list.",
    });
  await tx.userGenre.deleteMany({ where: { userId } });
  if (valid.length)
    await tx.userGenre.createMany({ data: valid.map((c) => ({ userId, categoryId: c.id })) });
}

// ─── Onboarding ──────────────────────────────────────────────────────────────

export async function saveOnboardingGenres(actor: ActorRef, genreIds: string[]) {
  await db.$transaction((tx) => replaceGenres(tx, actor.userId, genreIds));
}

export async function saveOnboardingLocation(
  actor: ActorRef,
  cityId: string,
  areaId: string | null,
) {
  const check = await validateLocation(cityId, areaId);
  if (!check.ok)
    throw new ServiceError("VALIDATION", check.message, { [check.field]: check.message });
  await db.userProfile.update({ where: { userId: actor.userId }, data: { cityId, areaId } });
}

/** Marks onboarding done (also used by "Skip for now"). Keeps the first completion time. */
export async function completeOnboarding(actor: ActorRef) {
  await db.userProfile.updateMany({
    where: { userId: actor.userId, onboardingCompletedAt: null },
    data: { onboardingCompletedAt: new Date() },
  });
}

// ─── Own profile (private view, for settings/onboarding) ────────────────────

export async function getOwnProfile(actor: ActorRef) {
  const user = await db.user.findUnique({
    where: { id: actor.userId },
    select: {
      name: true,
      email: true,
      emailVerified: true,
      createdAt: true,
      profile: {
        select: {
          handle: true,
          bio: true,
          cityId: true,
          areaId: true,
          avatarKey: true,
          onboardingCompletedAt: true,
        },
      },
      genres: { select: { categoryId: true } },
    },
  });
  if (!user?.profile) throw new ServiceError("NOT_FOUND", "Profile not found.");
  return {
    name: user.name,
    email: user.email,
    handle: user.profile.handle,
    bio: user.profile.bio ?? "",
    cityId: user.profile.cityId,
    areaId: user.profile.areaId,
    avatarUrl: user.profile.avatarKey ? storage.url(user.profile.avatarKey) : null,
    onboarded: Boolean(user.profile.onboardingCompletedAt),
    genreIds: user.genres.map((g) => g.categoryId),
  };
}
export type OwnProfile = Awaited<ReturnType<typeof getOwnProfile>>;

/** Returns the old handle so callers can invalidate its cache entry. */
export async function updateProfile(actor: ActorRef, input: ProfileUpdateInput) {
  const check = await validateLocation(input.cityId, input.areaId);
  if (!check.ok)
    throw new ServiceError("VALIDATION", check.message, { [check.field]: check.message });

  const before = await db.userProfile.findUnique({
    where: { userId: actor.userId },
    select: { handle: true },
  });
  if (!before) throw new ServiceError("NOT_FOUND", "Profile not found.");

  try {
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: actor.userId }, data: { name: input.name } });
      await tx.userProfile.update({
        where: { userId: actor.userId },
        data: {
          handle: input.handle,
          bio: input.bio || null,
          cityId: input.cityId,
          areaId: input.areaId,
        },
      });
      await replaceGenres(tx, actor.userId, input.genreIds);
    });
  } catch (e) {
    if (isUniqueViolation(e))
      throw new ServiceError("DUPLICATE", "That handle is taken.", {
        handle: "That handle is taken. Try another.",
      });
    throw e;
  }
  return { previousHandle: before.handle, handle: input.handle };
}

/** Stores a processed avatar and removes the previous file. */
export async function setAvatar(actor: ActorRef, webp: Buffer) {
  const key = `avatars/${actor.userId.toLowerCase()}/${randomBytes(8).toString("hex")}.webp`;
  await storage.put(key, webp, "image/webp");
  const before = await db.userProfile.findUnique({
    where: { userId: actor.userId },
    select: { avatarKey: true },
  });
  await db.userProfile.update({ where: { userId: actor.userId }, data: { avatarKey: key } });
  if (before?.avatarKey) await storage.delete(before.avatarKey).catch(() => {});
  return { url: storage.url(key) };
}

export async function removeAvatar(actor: ActorRef) {
  const before = await db.userProfile.findUnique({
    where: { userId: actor.userId },
    select: { avatarKey: true },
  });
  await db.userProfile.update({ where: { userId: actor.userId }, data: { avatarKey: null } });
  if (before?.avatarKey) await storage.delete(before.avatarKey).catch(() => {});
}

// ─── Public profile ──────────────────────────────────────────────────────────

/**
 * Public DTO. Built from an explicit select: email, role, status and wallet are
 * never read here, so they can't leak. Full surname is reduced to an initial.
 */
export async function loadPublicProfile(handle: string) {
  const profile = await db.userProfile.findUnique({
    where: { handle },
    select: {
      userId: true,
      handle: true,
      bio: true,
      avatarKey: true,
      completedExchangeCount: true,
      ratingSum: true,
      ratingCount: true,
      createdAt: true,
      city: { select: { name: true } },
      area: { select: { name: true } },
      user: {
        select: {
          name: true,
          status: true,
          genres: { select: { category: { select: { slug: true, name: true, sortOrder: true } } } },
        },
      },
    },
  });
  if (!profile || profile.user.status !== "ACTIVE") return null;
  return {
    userId: profile.userId,
    handle: profile.handle,
    name: publicName(profile.user.name),
    bio: profile.bio,
    avatarUrl: profile.avatarKey ? storage.url(profile.avatarKey) : null,
    city: profile.city?.name ?? null,
    area: profile.area?.name ?? null,
    memberSince: profile.createdAt.toISOString(),
    genres: profile.user.genres
      .map((g) => g.category)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ slug, name }) => ({ slug, name })),
    completedExchanges: profile.completedExchangeCount,
    rating:
      profile.ratingCount > 0
        ? {
            average: Math.round((profile.ratingSum / profile.ratingCount) * 10) / 10,
            count: profile.ratingCount,
          }
        : null,
  };
}
export type PublicProfile = NonNullable<Awaited<ReturnType<typeof loadPublicProfile>>>;

/** Cached public profile; invalidated via userTag()/handleTag() after edits. */
export async function getPublicProfile(handle: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(handleTag(handle));
  const profile = await loadPublicProfile(handle);
  if (profile) cacheTag(userTag(profile.userId));
  return profile;
}
