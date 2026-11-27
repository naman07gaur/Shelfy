"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Route } from "next";
import { isAPIError } from "better-auth/api";
import { RATE_LIMITS } from "@/config/security";
import { auth } from "@/server/auth/auth";
import { homePathFor, safeNextPath } from "@/server/auth/session";
import { checkRateLimits, retryMessage } from "@/server/infra/rate-limit";
import { clientIp, rateKey } from "@/server/infra/request";
import { db } from "@/server/infra/db";
import { setSignupCity } from "@/server/services/profiles";
import { validateLocation } from "@/server/services/locations";
import { fail, type ActionResult } from "@/server/services/errors";
import { logError } from "@/server/infra/logger";
import {
  forgotPasswordSchema,
  logInSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  signUpSchema,
  toFieldErrors,
} from "@/lib/validation/auth";

const VERIFY_CALLBACK = "/verify-email";

function apiCode(e: unknown): string | undefined {
  if (!isAPIError(e)) return undefined;
  const body = e.body as { code?: string } | undefined;
  return body?.code;
}

export async function signUpAction(input: unknown): Promise<ActionResult<{ email: string }>> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const { name, email, password, cityId } = parsed.data;

  const limited = await checkRateLimits([
    { key: rateKey("signup:ip", await clientIp()), rule: RATE_LIMITS.signUpPerIp },
  ]);
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));

  const location = await validateLocation(cityId, null);
  if (!location.ok) return fail("VALIDATION", location.message, { cityId: location.message });

  try {
    const result = await auth.api.signUpEmail({
      body: { name, email, password, callbackURL: VERIFY_CALLBACK },
      headers: await headers(),
    });
    // For an email that's already registered Better Auth returns a look-alike user
    // that doesn't exist, so this quietly does nothing (no account enumeration).
    await setSignupCity(result.user.id, cityId);
  } catch (e) {
    const code = apiCode(e);
    if (code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG")
      return fail("VALIDATION", "Check your password.", { password: "Use 8–128 characters." });
    logError(e, "signUp failed");
    return fail("INTERNAL", "We couldn’t create your account just now. Please try again.");
  }
  return { ok: true, data: { email } };
}

export async function logInAction(
  input: unknown,
  next?: string | null,
): Promise<ActionResult<{ unverified: true; email: string }>> {
  const parsed = logInSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const { email, password } = parsed.data;

  const limited = await checkRateLimits([
    { key: rateKey("login:ip", await clientIp()), rule: RATE_LIMITS.logInPerIp },
    { key: rateKey("login:email", email), rule: RATE_LIMITS.logInPerEmail },
  ]);
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));

  let userId: string;
  try {
    const result = await auth.api.signInEmail({
      body: { email, password, callbackURL: VERIFY_CALLBACK },
      headers: await headers(),
    });
    userId = result.user.id;
  } catch (e) {
    const code = apiCode(e);
    // Better Auth has just re-sent the verification link (sendOnSignIn).
    if (code === "EMAIL_NOT_VERIFIED") return { ok: true, data: { unverified: true, email } };
    if (code === "ACCOUNT_SUSPENDED")
      return fail(
        "SUSPENDED",
        "This account is suspended. Contact us if you think this is a mistake.",
      );
    if (
      code === "INVALID_EMAIL_OR_PASSWORD" ||
      code === "INVALID_PASSWORD" ||
      code === "CREDENTIAL_ACCOUNT_NOT_FOUND"
    )
      return fail(
        "UNAUTHENTICATED",
        "That email and password don’t match. Try again or reset your password.",
      );
    logError(e, "logIn failed");
    return fail("INTERNAL", "We couldn’t log you in just now. Please try again.");
  }

  const profile = await db.userProfile.findUnique({
    where: { userId },
    select: { handle: true, onboardingCompletedAt: true },
  });
  const destination =
    safeNextPath(next) ??
    homePathFor({
      handle: profile?.handle ?? null,
      onboarded: Boolean(profile?.onboardingCompletedAt),
    });
  redirect(destination as Route);
}

export async function logOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}

export async function requestPasswordResetAction(input: unknown): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));

  const limited = await checkRateLimits([
    { key: rateKey("reset:ip", await clientIp()), rule: RATE_LIMITS.passwordResetPerIp },
    { key: rateKey("reset:email", parsed.data.email), rule: RATE_LIMITS.passwordResetPerEmail },
  ]);
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));

  try {
    await auth.api.requestPasswordReset({
      body: { email: parsed.data.email, redirectTo: "/reset-password" },
      headers: await headers(),
    });
  } catch (e) {
    logError(e, "requestPasswordReset failed");
  }
  // Same answer whether or not the account exists.
  return { ok: true, data: undefined };
}

export async function resetPasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  try {
    await auth.api.resetPassword({
      body: { newPassword: parsed.data.password, token: parsed.data.token },
      headers: await headers(),
    });
  } catch (e) {
    const code = apiCode(e);
    if (code === "INVALID_TOKEN" || code === "TOKEN_EXPIRED")
      return fail(
        "INVALID_STATE",
        "This reset link has expired or was already used. Request a new one.",
      );
    logError(e, "resetPassword failed");
    return fail("INTERNAL", "We couldn’t reset your password just now. Please try again.");
  }
  redirect("/login?reset=1");
}

export async function resendVerificationAction(input: unknown): Promise<ActionResult> {
  const parsed = resendVerificationSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));

  const limited = await checkRateLimits([
    {
      key: rateKey("verify:email", parsed.data.email),
      rule: RATE_LIMITS.verificationResendPerEmail,
    },
  ]);
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));

  try {
    await auth.api.sendVerificationEmail({
      body: { email: parsed.data.email, callbackURL: VERIFY_CALLBACK },
      headers: await headers(),
    });
  } catch {
    // Unknown or already-verified emails get the same response.
  }
  return { ok: true, data: undefined };
}
