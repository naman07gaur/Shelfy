"use server";

import { refresh, updateTag } from "next/cache";
import { RATE_LIMITS } from "@/config/security";
import { getActor } from "@/server/auth/session";
import { checkRateLimit, retryMessage } from "@/server/infra/rate-limit";
import { rateKey } from "@/server/infra/request";
import { fail, ServiceError, type ActionResult } from "@/server/services/errors";
import { userTag } from "@/server/services/profiles";
import { createReport } from "@/server/services/reports";
import { createReview, updateReview } from "@/server/services/reviews";
import { toFieldErrors } from "@/lib/validation/auth";
import { reportSchema, reviewSchema } from "@/lib/validation/trust";
import { logError } from "@/server/infra/logger";

function fromError(e: unknown): ActionResult<never> {
  if (e instanceof ServiceError) return fail(e.code, e.message, e.fieldErrors);
  logError(e, "action failed");
  return fail("INTERNAL", "Something went wrong. Please try again.");
}

export async function saveReviewAction(
  input: unknown,
  mode: "create" | "update",
): Promise<ActionResult> {
  const actor = await getActor();
  if (!actor) return fail("UNAUTHENTICATED", "Log in to continue.");
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  try {
    const r =
      mode === "create"
        ? await createReview(actor, parsed.data)
        : await updateReview(actor, parsed.data);
    updateTag(userTag(r.revieweeId));
    refresh();
    return { ok: true, data: undefined };
  } catch (e) {
    return fromError(e);
  }
}

export async function reportAction(input: unknown): Promise<ActionResult> {
  const actor = await getActor();
  if (!actor) return fail("UNAUTHENTICATED", "Log in to report.");
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const limited = await checkRateLimit(
    rateKey("report:user", actor.userId),
    RATE_LIMITS.reportPerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));
  try {
    await createReport(actor, parsed.data);
    return { ok: true, data: undefined };
  } catch (e) {
    return fromError(e);
  }
}
