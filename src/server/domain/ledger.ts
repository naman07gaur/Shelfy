/**
 * Ledger entry shapes and presentation. Pure; no I/O.
 * Delta shapes mirror the WalletTransaction_delta_shape CHECK in the database.
 */

export type LedgerType =
  | "RESERVE"
  | "RELEASE"
  | "SPEND"
  | "EARN"
  | "PURCHASE"
  | "REFUND"
  | "ADMIN_ADJUSTMENT"
  | "PROMO_GRANT";

export type Deltas = { availableDelta: number; reservedDelta: number };

function assertCredits(n: number, allowNegative = false) {
  if (!Number.isInteger(n)) throw new Error(`Credits must be whole numbers, got ${n}`);
  if (n === 0 || (!allowNegative && n < 0)) throw new Error(`Invalid credit amount ${n}`);
}

/** The (available, reserved) change an entry of this type and amount makes. */
export function deltasFor(type: LedgerType, amount: number): Deltas {
  assertCredits(amount, type === "ADMIN_ADJUSTMENT");
  switch (type) {
    case "RESERVE":
      return { availableDelta: -amount, reservedDelta: amount };
    case "RELEASE":
    case "REFUND":
      return { availableDelta: amount, reservedDelta: -amount };
    case "SPEND":
      return { availableDelta: 0, reservedDelta: -amount };
    case "EARN":
    case "PURCHASE":
    case "PROMO_GRANT":
    case "ADMIN_ADJUSTMENT":
      return { availableDelta: amount, reservedDelta: 0 };
  }
}

export type LedgerRow = {
  id: string;
  type: LedgerType;
  availableDelta: number;
  reservedDelta: number;
  availableAfter: number;
  exchangeId: string | null;
  description: string;
  createdAt: Date;
};

export type PresentedRow = {
  id: string;
  label: string;
  description: string;
  /** Signed change to spendable credits as the reader experiences it. */
  amount: number;
  tone: "in" | "out" | "held" | "returned" | "neutral";
  balanceAfter: number;
  createdAt: Date;
};

const LABEL: Record<LedgerType, string> = {
  RESERVE: "Held",
  RELEASE: "Released",
  SPEND: "Spent",
  EARN: "Earned",
  PURCHASE: "Purchased",
  REFUND: "Refunded",
  ADMIN_ADJUSTMENT: "Adjustment",
  PROMO_GRANT: "Welcome credits",
};

/**
 * Reader-facing history. A hold (RESERVE) that has been released or spent nets out
 * internally, so only the outcome is shown: a released hold disappears entirely, and
 * a spent hold shows once as "Spent". Holds still pending show as "Held".
 * Rows must be for one wallet, newest first.
 */
export function presentLedger(rows: LedgerRow[]): PresentedRow[] {
  const settledExchanges = new Set(
    rows
      .filter(
        (r) => r.exchangeId && (r.type === "RELEASE" || r.type === "SPEND" || r.type === "REFUND"),
      )
      .map((r) => r.exchangeId),
  );
  const out: PresentedRow[] = [];
  for (const r of rows) {
    const settled = r.exchangeId != null && settledExchanges.has(r.exchangeId);
    if (r.type === "RESERVE" && settled) continue; // replaced by its outcome
    if (r.type === "RELEASE" && r.exchangeId) continue; // hold + release = nothing happened
    const amount =
      r.type === "SPEND"
        ? r.reservedDelta
        : r.type === "RESERVE"
          ? -r.reservedDelta
          : r.availableDelta;
    out.push({
      id: r.id,
      label: LABEL[r.type],
      description: r.description,
      amount,
      // A refund returns held credits: it isn't new money, so it's shown as "returned".
      tone:
        r.type === "RESERVE"
          ? "held"
          : r.type === "REFUND"
            ? "returned"
            : amount > 0
              ? "in"
              : amount < 0
                ? "out"
                : "neutral",
      balanceAfter: r.availableAfter,
      createdAt: r.createdAt,
    });
  }
  return out;
}
