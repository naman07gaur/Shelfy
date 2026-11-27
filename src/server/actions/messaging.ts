"use server";

import { refresh } from "next/cache";
import { RATE_LIMITS } from "@/config/security";
import { getActor } from "@/server/auth/session";
import { checkRateLimit, retryMessage } from "@/server/infra/rate-limit";
import { rateKey } from "@/server/infra/request";
import { fail, ServiceError, type ActionResult } from "@/server/services/errors";
import { agreeMeetupPlan, proposeMeetupPlan } from "@/server/services/exchanges";
import {
  getMessages,
  sendMessage,
  unreadMessageCount,
  type ChatMessage,
} from "@/server/services/messaging";
import { unreadCount } from "@/server/services/notifications";
import { toFieldErrors } from "@/lib/validation/auth";
import { meetupPlanSchema, messageSchema } from "@/lib/validation/messaging";
import { logError } from "@/server/infra/logger";

function fromError(e: unknown): ActionResult<never> {
  if (e instanceof ServiceError) return fail(e.code, e.message, e.fieldErrors);
  logError(e, "action failed");
  return fail("INTERNAL", "Something went wrong. Please try again.");
}

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;

export async function sendMessageAction(input: unknown): Promise<ActionResult> {
  const actor = await getActor();
  if (!actor) return fail("UNAUTHENTICATED", "Log in to send messages.");
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", toFieldErrors(parsed.error).body ?? "Check your message.");
  const limited = await checkRateLimit(
    rateKey("message:user", actor.userId),
    RATE_LIMITS.messagePerUser,
  );
  if (!limited.ok) return fail("RATE_LIMITED", retryMessage(limited.retryAfterSeconds));
  try {
    await sendMessage(actor, parsed.data.exchangeId, parsed.data.body);
    return { ok: true, data: undefined };
  } catch (e) {
    return fromError(e);
  }
}

/** Polled every few seconds by an open chat: messages after `cursor`. */
export async function pollMessagesAction(
  exchangeId: unknown,
  cursor: unknown,
): Promise<{ messages: ChatMessage[]; open: boolean; cursor: string | null } | null> {
  const actor = await getActor();
  if (!actor || !isId(exchangeId)) return null;
  const after = typeof cursor === "string" && cursor.length <= 80 ? cursor : null;
  try {
    return await getMessages(actor, exchangeId, after);
  } catch {
    return null;
  }
}

/** Header badges, polled in the background while a tab is visible. */
export async function unreadCountsAction() {
  const actor = await getActor();
  if (!actor) return null;
  const [notifications, messages] = await Promise.all([
    unreadCount(actor.userId),
    unreadMessageCount(actor.userId),
  ]);
  return { notifications, messages };
}

export async function proposePlanAction(input: unknown): Promise<ActionResult> {
  const actor = await getActor();
  if (!actor) return fail("UNAUTHENTICATED", "Log in to continue.");
  const parsed = meetupPlanSchema.safeParse(input);
  if (!parsed.success)
    return fail("VALIDATION", "Check the highlighted fields.", toFieldErrors(parsed.error));
  try {
    await proposeMeetupPlan(actor, parsed.data);
    refresh();
    return { ok: true, data: undefined };
  } catch (e) {
    return fromError(e);
  }
}

export async function agreePlanAction(exchangeId: unknown): Promise<ActionResult> {
  const actor = await getActor();
  if (!actor) return fail("UNAUTHENTICATED", "Log in to continue.");
  if (!isId(exchangeId)) return fail("VALIDATION", "Unknown exchange.");
  try {
    await agreeMeetupPlan(actor, exchangeId);
    refresh();
    return { ok: true, data: undefined };
  } catch (e) {
    return fromError(e);
  }
}
