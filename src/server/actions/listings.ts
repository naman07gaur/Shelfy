"use server";

import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import type { Route } from "next";
import { RATE_LIMITS } from "@/config/security";
import { getActor, type Actor } from "@/server/auth/session";
import { checkRateLimit, retryMessage } from "@/server/infra/rate-limit";
import { rateKey } from "@/server/infra/request";
import { fail, ServiceError, type ActionResult } from "@/server/services/errors";
import { listingTag } from "@/server/services/listing-queries";
import {
  createListing,
  filterLiveStagedImages,
  pauseListing,
  removeListing,
  resumeListing,
  updateListing,
} from "@/server/services/listings";
import { userTag } from "@/server/services/profiles";
import { LISTINGS_TAG } from "@/server/services/search";
import { toFieldErrors } from "@/lib/validation/auth";
import { listingInputSchema } from "@/lib/validation/listing";
import { logError } from "@/server/infra/logger";

async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  return actor;
}

function fromError(e: unknown): ActionResult<never> {
  if (e instanceof ServiceError) return fail(e.code, e.message, e.fieldErrors);
  logError(e, "action failed");
  return fail("INTERNAL", "Something went wrong. Please try again.");
}

function invalidate(actor: Actor, listingId: string) {
  updateTag(listingTag(listingId));
  updateTag(userTag(actor.userId));
  updateTag(LISTINGS_TAG);
}

export async function createListingAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const actor = await requireActor();
  const parsed = listingInputSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const limited = await checkRateLimit(
    rateKey("listing:user", actor.userId),
    RATE_LIMITS.listingWritePerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));
  try {
    const { id } = await createListing(actor, parsed.data);
    invalidate(actor, id);
    return { ok: true, data: { id } };
  } catch (e) {
    return fromError(e);
  }
}

export async function updateListingAction(
  listingId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const actor = await requireActor();
  if (typeof listingId !== "string" || listingId.length > 64)
    return fail("NOT_FOUND", "Listing not found.");
  const parsed = listingInputSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const limited = await checkRateLimit(
    rateKey("listing:user", actor.userId),
    RATE_LIMITS.listingWritePerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));
  try {
    await updateListing(actor, listingId, parsed.data);
    invalidate(actor, listingId);
    return { ok: true, data: { id: listingId } };
  } catch (e) {
    return fromError(e);
  }
}

const STATUS_ACTIONS = {
  pause: pauseListing,
  resume: resumeListing,
  remove: removeListing,
} as const;

export async function setListingStatusAction(
  listingId: string,
  action: keyof typeof STATUS_ACTIONS,
): Promise<ActionResult> {
  const actor = await requireActor();
  const run = STATUS_ACTIONS[action];
  if (!run || typeof listingId !== "string" || listingId.length > 64)
    return fail("VALIDATION", "Unknown action.");
  try {
    await run(actor, listingId);
  } catch (e) {
    return fromError(e);
  }
  invalidate(actor, listingId);
  if (action === "remove") redirect(`/u/${actor.handle}` as Route);
  refresh();
  return { ok: true, data: undefined };
}

/** Drafts live in the browser; this tells the flow which of its uploaded photos still exist. */
export async function checkDraftImagesAction(ids: unknown): Promise<{ id: string; url: string }[]> {
  const actor = await requireActor();
  if (!Array.isArray(ids) || !ids.every((i) => typeof i === "string")) return [];
  return filterLiveStagedImages(actor, ids as string[]);
}
