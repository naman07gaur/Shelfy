import { describe, expect, it } from "vitest";
import {
  availableActions,
  transition,
  type ActorRole,
  type ExchangeEvent,
  type ExchangeStatus,
  type ExchangeType,
} from "@/server/domain/exchange-machine";

const STATUSES: ExchangeStatus[] = [
  "REQUESTED",
  "PROPOSED",
  "ACCEPTED",
  "READY",
  "AWAITING_CONFIRMATION",
  "COMPLETED",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
  "DISPUTED",
];
const EVENTS: ExchangeEvent[] = [
  "accept",
  "decline",
  "withdraw",
  "expire",
  "agreePlan",
  "revisePlan",
  "cancel",
  "confirm",
  "dispute",
  "autoComplete",
  "resolveComplete",
  "resolveCancel",
];
const ROLES: ActorRole[] = ["initiator", "counterparty", "system", "admin"];

/**
 * Every allowed transition, written out by hand from PRODUCT_SPEC §7.
 * Anything not listed here must be rejected.
 * Key: type|from|event|role → to
 */
const ALLOWED: Record<string, ExchangeStatus> = {};
for (const type of ["CREDIT", "DIRECT"] as ExchangeType[]) {
  const open = type === "CREDIT" ? "REQUESTED" : "PROPOSED";
  const add = (
    from: ExchangeStatus,
    event: ExchangeEvent,
    roles: ActorRole[],
    to: ExchangeStatus,
  ) => roles.forEach((r) => (ALLOWED[`${type}|${from}|${event}|${r}`] = to));
  add(open, "accept", ["counterparty"], "ACCEPTED");
  add(open, "decline", ["counterparty"], "DECLINED");
  add(open, "withdraw", ["initiator"], "CANCELLED");
  add(open, "expire", ["system"], "EXPIRED");
  add("ACCEPTED", "agreePlan", ["initiator", "counterparty"], "READY");
  add("READY", "revisePlan", ["initiator", "counterparty"], "ACCEPTED");
  for (const from of ["ACCEPTED", "READY"] as const) {
    add(from, "cancel", ["initiator", "counterparty"], "CANCELLED");
    add(from, "confirm", ["initiator", "counterparty"], "AWAITING_CONFIRMATION");
  }
  add("AWAITING_CONFIRMATION", "confirm", ["initiator", "counterparty"], "AWAITING_CONFIRMATION");
  for (const from of ["ACCEPTED", "READY", "AWAITING_CONFIRMATION"] as const)
    add(from, "dispute", ["initiator", "counterparty"], "DISPUTED");
  add("AWAITING_CONFIRMATION", "autoComplete", ["system"], "COMPLETED");
  add("DISPUTED", "resolveComplete", ["admin"], "COMPLETED");
  add("DISPUTED", "resolveCancel", ["admin"], "CANCELLED");
}

describe("exchange state machine: the full table", () => {
  const cases: [string, ExchangeType, ExchangeStatus, ExchangeEvent, ActorRole][] = [];
  for (const type of ["CREDIT", "DIRECT"] as ExchangeType[])
    for (const s of STATUSES)
      for (const e of EVENTS)
        for (const r of ROLES) cases.push([`${type}|${s}|${e}|${r}`, type, s, e, r]);

  it(`checks all ${cases.length} combinations`, () => {
    let allowed = 0;
    for (const [key, type, from, event, role] of cases) {
      const result = transition(type, from, event, role);
      const expected = ALLOWED[key];
      if (expected) {
        allowed++;
        expect(result, key).toEqual({ ok: true, to: expected });
      } else {
        expect(result.ok, key).toBe(false);
      }
    }
    expect(allowed).toBe(Object.keys(ALLOWED).length);
  });

  it("never leaves a terminal state", () => {
    for (const type of ["CREDIT", "DIRECT"] as ExchangeType[])
      for (const s of ["COMPLETED", "DECLINED", "CANCELLED", "EXPIRED"] as ExchangeStatus[])
        for (const e of EVENTS)
          for (const r of ROLES) expect(transition(type, s, e, r).ok).toBe(false);
  });
});

describe("two-party confirmation", () => {
  it("first confirmation waits, second completes, repeats are refused", () => {
    expect(transition("CREDIT", "ACCEPTED", "confirm", "initiator")).toEqual({
      ok: true,
      to: "AWAITING_CONFIRMATION",
    });
    expect(
      transition("CREDIT", "AWAITING_CONFIRMATION", "confirm", "counterparty", {
        otherConfirmed: true,
      }),
    ).toEqual({ ok: true, to: "COMPLETED" });
    expect(
      transition("CREDIT", "AWAITING_CONFIRMATION", "confirm", "initiator", {
        actorConfirmed: true,
      }),
    ).toEqual({ ok: false, reason: "ALREADY_CONFIRMED" });
  });

  it("after anyone confirms, cancelling is no longer possible (only waiting or disputing)", () => {
    expect(
      availableActions("CREDIT", "AWAITING_CONFIRMATION", "initiator", { actorConfirmed: true }),
    ).toEqual(["dispute"]);
    expect(
      availableActions("CREDIT", "AWAITING_CONFIRMATION", "counterparty", { otherConfirmed: true }),
    ).toEqual(["confirm", "dispute"]);
  });

  it("offers the right buttons for an open request", () => {
    expect(availableActions("CREDIT", "REQUESTED", "counterparty")).toEqual(["accept", "decline"]);
    expect(availableActions("CREDIT", "REQUESTED", "initiator")).toEqual(["withdraw"]);
    expect(availableActions("DIRECT", "PROPOSED", "counterparty")).toEqual(["accept", "decline"]);
    expect(availableActions("CREDIT", "ACCEPTED", "initiator")).toEqual([
      "agreePlan",
      "cancel",
      "confirm",
      "dispute",
    ]);
  });
});
