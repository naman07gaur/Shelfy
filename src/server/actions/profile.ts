"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import type { Route } from "next";
import { isAPIError } from "better-auth/api";
import { env } from "@/config/env";
import { RATE_LIMITS } from "@/config/security";
import { auth } from "@/server/auth/auth";
import { getActor, type Actor } from "@/server/auth/session";
import { db } from "@/server/infra/db";
import { email } from "@/server/infra/email";
import { passwordChangedMessage } from "@/server/infra/email/templates";
import { checkRateLimit, retryMessage } from "@/server/infra/rate-limit";
import { rateKey } from "@/server/infra/request";
import { fail, ServiceError, type ActionResult } from "@/server/services/errors";
import {
  completeOnboarding,
  handleTag,
  removeAvatar,
  saveOnboardingGenres,
  saveOnboardingLocation,
  updateProfile,
  userTag,
} from "@/server/services/profiles";
import { changePasswordSchema, toFieldErrors } from "@/lib/validation/auth";
import { logError } from "@/server/infra/logger";
import {
  onboardingGenresSchema,
  onboardingLocationSchema,
  profileUpdateSchema,
} from "@/lib/validation/profile";

async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  return actor;
}

function fromServiceError(e: unknown): ActionResult<never> {
  if (e instanceof ServiceError) return fail(e.code, e.message, e.fieldErrors);
  logError(e, "action failed");
  return fail("INTERNAL", "Something went wrong. Please try again.");
}

// ─── Onboarding ──────────────────────────────────────────────────────────────

export async function saveGenresAction(input: unknown): Promise<ActionResult> {
  const actor = await requireActor();
  const parsed = onboardingGenresSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Pick genres from the list.", toFieldErrors(parsed.error));
  try {
    await saveOnboardingGenres(actor, parsed.data.genreIds);
  } catch (e) {
    return fromServiceError(e);
  }
  updateTag(userTag(actor.userId));
  return { ok: true, data: undefined };
}

export async function saveLocationAction(input: unknown): Promise<ActionResult> {
  const actor = await requireActor();
  const parsed = onboardingLocationSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  try {
    await saveOnboardingLocation(actor, parsed.data.cityId, parsed.data.areaId);
  } catch (e) {
    return fromServiceError(e);
  }
  updateTag(userTag(actor.userId));
  return { ok: true, data: undefined };
}

/** Finish (or skip) onboarding, then go to Discover (brief step 4) or straight to listing a book. */
export async function finishOnboardingAction(then: "discover" | "list" | "profile" = "discover") {
  const actor = await requireActor();
  await completeOnboarding(actor);
  updateTag(userTag(actor.userId));
  refresh(); // the header (shared layout) shows onboarding state
  redirect(
    then === "list"
      ? "/books/new"
      : then === "profile"
        ? (`/u/${actor.handle}` as Route)
        : "/discover",
  );
}

// ─── Settings ────────────────────────────────────────────────────────────────

export async function updateProfileAction(
  input: unknown,
): Promise<ActionResult<{ handle: string }>> {
  const actor = await requireActor();
  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));

  const limited = await checkRateLimit(
    rateKey("profile:user", actor.userId),
    RATE_LIMITS.profileUpdatePerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));

  try {
    const { previousHandle, handle } = await updateProfile(actor, parsed.data);
    updateTag(userTag(actor.userId));
    updateTag(handleTag(previousHandle));
    updateTag(handleTag(handle));
    refresh(); // name/handle also appear in the header's account menu
    return { ok: true, data: { handle } };
  } catch (e) {
    return fromServiceError(e);
  }
}

export async function removeAvatarAction(): Promise<ActionResult> {
  const actor = await requireActor();
  await removeAvatar(actor);
  updateTag(userTag(actor.userId));
  refresh();
  return { ok: true, data: undefined };
}

export async function changePasswordAction(input: unknown): Promise<ActionResult> {
  const actor = await requireActor();
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));

  const limited = await checkRateLimit(
    rateKey("password:user", actor.userId),
    RATE_LIMITS.changePasswordPerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));

  try {
    await auth.api.changePassword({
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.password,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
  } catch (e) {
    const code = isAPIError(e) ? (e.body as { code?: string } | undefined)?.code : undefined;
    if (code === "INVALID_PASSWORD")
      return fail("VALIDATION", "Check the highlighted fields.", {
        currentPassword: "That’s not your current password.",
      });
    logError(e, "changePassword failed");
    return fail("INTERNAL", "We couldn’t change your password just now. Please try again.");
  }

  const user = await db.user.findUnique({
    where: { id: actor.userId },
    select: { email: true, name: true },
  });
  if (user) {
    await email
      .send(passwordChangedMessage(user.email, user.name, `${env.APP_URL}/forgot-password`))
      .catch((e) => logError(e, "password-changed email failed"));
  }
  return { ok: true, data: undefined };
}

/** Signs out one of the user's own sessions (never someone else's). */
export async function revokeSessionAction(sessionId: string): Promise<ActionResult> {
  const actor = await requireActor();
  if (typeof sessionId !== "string" || sessionId.length > 128)
    return fail("VALIDATION", "Unknown session.");
  await db.session.deleteMany({ where: { id: sessionId, userId: actor.userId } });
  return { ok: true, data: undefined };
}

export async function revokeOtherSessionsAction(): Promise<ActionResult> {
  await requireActor();
  await auth.api.revokeOtherSessions({ headers: await headers() });
  return { ok: true, data: undefined };
}
