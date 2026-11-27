"use server";

import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import type { Route } from "next";
import { RATE_LIMITS } from "@/config/security";
import { getActor, type Actor } from "@/server/auth/session";
import { checkRateLimit, retryMessage } from "@/server/infra/rate-limit";
import { rateKey } from "@/server/infra/request";
import { fail, ServiceError, type ActionResult } from "@/server/services/errors";
import {
  acceptExchange,
  cancelExchange,
  confirmHandover,
  declineExchange,
  openDispute,
  proposeDirectExchange,
  requestCreditExchange,
  withdrawExchange,
} from "@/server/services/exchanges";
import { participantIds } from "@/server/services/exchange-queries";
import { listingTag } from "@/server/services/listing-queries";
import { userTag } from "@/server/services/profiles";
import { LISTINGS_TAG } from "@/server/services/search";
import { toFieldErrors } from "@/lib/validation/auth";
import { logError } from "@/server/infra/logger";
import {
  cancelSchema,
  disputeSchema,
  proposeSwapSchema,
  requestExchangeSchema,
} from "@/lib/validation/exchange";

async function requireActor(next: string): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect(`/login?next=${encodeURIComponent(next)}` as Route);
  return actor;
}

function fromError(e: unknown): ActionResult<never> {
  if (e instanceof ServiceError) return fail(e.code, e.message, e.fieldErrors);
  logError(e, "action failed");
  return fail("INTERNAL", "Something went wrong. Please try again.");
}

/** Books changed status and wallets/profiles of both readers may have changed. */
async function invalidate(exchangeId: string, listingIds: string[]) {
  for (const id of listingIds) updateTag(listingTag(id));
  if (listingIds.length) updateTag(LISTINGS_TAG);
  for (const u of await participantIds(exchangeId)) updateTag(userTag(u));
  refresh();
}

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;

export async function requestBookAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = requestExchangeSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const actor = await requireActor(`/books/${parsed.data.listingId}`);
  const limited = await checkRateLimit(
    rateKey("exchange:user", actor.userId),
    RATE_LIMITS.exchangeRequestPerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));
  try {
    const ex = await requestCreditExchange(actor, parsed.data);
    await invalidate(ex.id, []);
    return { ok: true, data: { id: ex.id } };
  } catch (e) {
    return fromError(e);
  }
}

export async function proposeSwapAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = proposeSwapSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", "Something’s missing from this swap.");
  const actor = await requireActor("/matches");
  const limited = await checkRateLimit(
    rateKey("exchange:user", actor.userId),
    RATE_LIMITS.exchangeRequestPerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));
  try {
    const ex = await proposeDirectExchange(actor, parsed.data);
    await invalidate(ex.id, []);
    return { ok: true, data: { id: ex.id } };
  } catch (e) {
    return fromError(e);
  }
}

type Simple = "accept" | "decline" | "withdraw" | "confirm";
const SIMPLE = {
  accept: acceptExchange,
  decline: declineExchange,
  withdraw: withdrawExchange,
  confirm: confirmHandover,
} as const;

export async function exchangeAction(exchangeId: unknown, action: Simple): Promise<ActionResult> {
  if (!isId(exchangeId) || !(action in SIMPLE)) return fail("VALIDATION", "Unknown action.");
  const actor = await requireActor(`/exchanges/${exchangeId}`);
  try {
    const r = await SIMPLE[action](actor, exchangeId);
    await invalidate(exchangeId, r.affectedListings);
    return { ok: true, data: undefined };
  } catch (e) {
    return fromError(e);
  }
}

export async function cancelExchangeAction(input: unknown): Promise<ActionResult> {
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const actor = await requireActor(`/exchanges/${parsed.data.exchangeId}`);
  try {
    const r = await cancelExchange(actor, parsed.data.exchangeId, parsed.data.reason);
    await invalidate(r.id, r.affectedListings);
    return { ok: true, data: undefined };
  } catch (e) {
    return fromError(e);
  }
}

export async function disputeExchangeAction(input: unknown): Promise<ActionResult> {
  const parsed = disputeSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  const actor = await requireActor(`/exchanges/${parsed.data.exchangeId}`);
  try {
    const r = await openDispute(actor, parsed.data.exchangeId, parsed.data.reason);
    await invalidate(r.id, []);
    return { ok: true, data: undefined };
  } catch (e) {
    return fromError(e);
  }
}
