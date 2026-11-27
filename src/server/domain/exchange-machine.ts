/**
 * Exchange state machine — docs/PRODUCT_SPEC.md §7. Pure; no I/O.
 * The service asks this function whether a transition is allowed, then applies the
 * side effects (credits, listings, notifications) in one transaction.
 */

export type ExchangeType = "CREDIT" | "DIRECT";
export type ExchangeStatus =
  | "REQUESTED"
  | "PROPOSED"
  | "ACCEPTED"
  | "READY"
  | "AWAITING_CONFIRMATION"
  | "COMPLETED"
  | "DECLINED"
  | "CANCELLED"
  | "EXPIRED"
  | "DISPUTED";

/** initiator = requester (CREDIT) or proposer (DIRECT); counterparty = owner or recipient. */
export type ActorRole = "initiator" | "counterparty" | "system" | "admin";

export type ExchangeEvent =
  | "accept"
  | "decline"
  | "withdraw"
  | "expire"
  | "agreePlan"
  | "revisePlan"
  | "cancel"
  | "confirm"
  | "dispute"
  | "autoComplete"
  | "resolveComplete"
  | "resolveCancel";

export type TransitionContext = {
  /** For "confirm": has this actor already confirmed? Has the other party? */
  actorConfirmed?: boolean;
  otherConfirmed?: boolean;
};

export type TransitionResult =
  | { ok: true; to: ExchangeStatus }
  | { ok: false; reason: "INVALID_STATE" | "FORBIDDEN" | "ALREADY_CONFIRMED" };

export const OPEN_STATUSES: readonly ExchangeStatus[] = ["REQUESTED", "PROPOSED"];
export const ACTIVE_STATUSES: readonly ExchangeStatus[] = [
  "ACCEPTED",
  "READY",
  "AWAITING_CONFIRMATION",
  "DISPUTED",
];
export const TERMINAL_STATUSES: readonly ExchangeStatus[] = [
  "COMPLETED",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
];

export const initialStatus = (type: ExchangeType): ExchangeStatus =>
  type === "CREDIT" ? "REQUESTED" : "PROPOSED";

const PARTICIPANTS: ActorRole[] = ["initiator", "counterparty"];

type Rule = { from: readonly ExchangeStatus[]; who: readonly ActorRole[]; to: ExchangeStatus };

function rulesFor(type: ExchangeType): Record<ExchangeEvent, Rule> {
  const open = [initialStatus(type)];
  return {
    accept: { from: open, who: ["counterparty"], to: "ACCEPTED" },
    decline: { from: open, who: ["counterparty"], to: "DECLINED" },
    withdraw: { from: open, who: ["initiator"], to: "CANCELLED" },
    expire: { from: open, who: ["system"], to: "EXPIRED" },
    agreePlan: { from: ["ACCEPTED"], who: PARTICIPANTS, to: "READY" },
    // Changing an agreed plan needs the other reader's agreement again.
    revisePlan: { from: ["READY"], who: PARTICIPANTS, to: "ACCEPTED" },
    // Once either party has confirmed (AWAITING_CONFIRMATION), nobody can cancel: wait or dispute.
    cancel: { from: ["ACCEPTED", "READY"], who: PARTICIPANTS, to: "CANCELLED" },
    confirm: {
      from: ["ACCEPTED", "READY", "AWAITING_CONFIRMATION"],
      who: PARTICIPANTS,
      to: "AWAITING_CONFIRMATION",
    },
    dispute: {
      from: ["ACCEPTED", "READY", "AWAITING_CONFIRMATION"],
      who: PARTICIPANTS,
      to: "DISPUTED",
    },
    autoComplete: { from: ["AWAITING_CONFIRMATION"], who: ["system"], to: "COMPLETED" },
    resolveComplete: { from: ["DISPUTED"], who: ["admin"], to: "COMPLETED" },
    resolveCancel: { from: ["DISPUTED"], who: ["admin"], to: "CANCELLED" },
  };
}

export function transition(
  type: ExchangeType,
  from: ExchangeStatus,
  event: ExchangeEvent,
  role: ActorRole,
  ctx: TransitionContext = {},
): TransitionResult {
  const rule = rulesFor(type)[event];
  if (!rule.who.includes(role)) return { ok: false, reason: "FORBIDDEN" };
  if (!rule.from.includes(from)) return { ok: false, reason: "INVALID_STATE" };

  if (event === "confirm") {
    if (ctx.actorConfirmed) return { ok: false, reason: "ALREADY_CONFIRMED" };
    // The second confirmation completes the exchange.
    return {
      ok: true,
      to:
        from === "AWAITING_CONFIRMATION" && ctx.otherConfirmed
          ? "COMPLETED"
          : "AWAITING_CONFIRMATION",
    };
  }
  return { ok: true, to: rule.to };
}

/** What a participant can do next (drives the exchange page's buttons). */
export function availableActions(
  type: ExchangeType,
  status: ExchangeStatus,
  role: ActorRole,
  ctx: TransitionContext = {},
): ExchangeEvent[] {
  const events: ExchangeEvent[] = [
    "accept",
    "decline",
    "withdraw",
    "agreePlan",
    "cancel",
    "confirm",
    "dispute",
  ];
  return events.filter((e) => transition(type, status, e, role, ctx).ok);
}
