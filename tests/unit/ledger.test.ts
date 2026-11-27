import { describe, expect, it } from "vitest";
import { deltasFor, presentLedger, type LedgerRow } from "@/server/domain/ledger";

const row = (
  o: Partial<LedgerRow> & Pick<LedgerRow, "type" | "availableDelta" | "reservedDelta">,
): LedgerRow => ({
  id: Math.random().toString(36),
  availableAfter: 0,
  exchangeId: null,
  description: "",
  createdAt: new Date(0),
  ...o,
});

describe("ledger shapes", () => {
  it.each([
    ["RESERVE", 300, -300, 300],
    ["RELEASE", 300, 300, -300],
    ["REFUND", 300, 300, -300],
    ["SPEND", 300, 0, -300],
    ["EARN", 300, 300, 0],
    ["PROMO_GRANT", 150, 150, 0],
    ["ADMIN_ADJUSTMENT", -20, -20, 0],
  ] as const)("%s %i → (%i, %i)", (type, amount, a, r) => {
    expect(deltasFor(type, amount)).toEqual({ availableDelta: a, reservedDelta: r });
  });

  it("refuses fractions, zero and negative amounts (except admin adjustments)", () => {
    expect(() => deltasFor("EARN", 1.5)).toThrow();
    expect(() => deltasFor("EARN", 0)).toThrow();
    expect(() => deltasFor("RESERVE", -1)).toThrow();
  });
});

describe("reader-facing history", () => {
  it("shows a refunded hold once, as returned credits", () => {
    const rows = presentLedger([
      row({ type: "REFUND", availableDelta: 50, reservedDelta: -50, exchangeId: "d" }),
      row({ type: "RESERVE", availableDelta: -50, reservedDelta: 50, exchangeId: "d" }),
    ]);
    expect(rows.map((r) => [r.label, r.amount, r.tone])).toEqual([["Refunded", 50, "returned"]]);
  });

  it("hides holds that were released, shows spent holds once, keeps pending holds", () => {
    const rows = presentLedger([
      row({
        type: "SPEND",
        availableDelta: 0,
        reservedDelta: -250,
        exchangeId: "b",
        description: "Book received",
      }),
      row({ type: "RELEASE", availableDelta: 300, reservedDelta: -300, exchangeId: "a" }),
      row({
        type: "RESERVE",
        availableDelta: -100,
        reservedDelta: 100,
        exchangeId: "c",
        description: "Held",
      }),
      row({ type: "RESERVE", availableDelta: -250, reservedDelta: 250, exchangeId: "b" }),
      row({ type: "RESERVE", availableDelta: -300, reservedDelta: 300, exchangeId: "a" }),
      row({ type: "PROMO_GRANT", availableDelta: 150, reservedDelta: 0, description: "Welcome" }),
    ]);
    expect(rows.map((r) => [r.label, r.amount, r.tone])).toEqual([
      ["Spent", -250, "out"],
      ["Held", -100, "held"],
      ["Welcome credits", 150, "in"],
    ]);
  });
});
