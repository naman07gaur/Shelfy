import "../helpers/email-capture";
import { describe, expect, it } from "vitest";
import { db } from "@/server/infra/db";
import { ServiceError } from "@/server/services/errors";
import {
  acceptExchange,
  autoCompleteDueExchanges,
  cancelExchange,
  confirmHandover,
  declineExchange,
  expireDueExchanges,
  openDispute,
  proposeDirectExchange,
  requestCreditExchange,
  withdrawExchange,
} from "@/server/services/exchanges";
import { pauseListing } from "@/server/services/listings";
import { addWish } from "@/server/services/wishlist";
import { getWallet, reconcileWallets } from "@/server/services/wallet";
import { makeListing, makeReader } from "../helpers/fixtures";

type R = { userId: string };

async function codeOf(p: Promise<unknown>) {
  try {
    await p;
    return "OK";
  } catch (e) {
    if (e instanceof ServiceError) return e.code;
    throw e;
  }
}

const request = (r: R, listingId: string) =>
  requestCreditExchange(r, { listingId, method: "MEETUP", note: "" });
const status = async (id: string) =>
  (await db.exchange.findUniqueOrThrow({ where: { id } })).status;
const listingStatus = async (id: string) =>
  (await db.bookListing.findUniqueOrThrow({ where: { id } })).status;
const wallet = (r: R) => getWallet(r.userId);

/** The four people's credits must always add up to what they started with. */
async function expectConserved(people: R[], total: number) {
  const ws = await Promise.all(people.map(wallet));
  expect(ws.reduce((s, w) => s + w.available + w.reserved, 0)).toBe(total);
  expect(await reconcileWallets()).toEqual([]);
}

describe("credit exchange lifecycle", () => {
  it("request → accept (others auto-declined) → confirm × 2 → credits move once", async () => {
    const owner = await makeReader("Owner Olivia");
    const a = await makeReader("Requester Arun", 500);
    const b = await makeReader("Requester Bela", 500);
    const book = await makeListing(owner);

    const exA = await request(a, book.id);
    const exB = await request(b, book.id);
    expect(await wallet(a)).toMatchObject({ available: 200, reserved: 300 });
    expect(
      await db.notification.count({ where: { userId: owner.userId, type: "EXCHANGE_REQUESTED" } }),
    ).toBe(2);

    // Rules on who can request.
    expect(await codeOf(request(a, book.id))).toBe("DUPLICATE");
    expect(await codeOf(request(owner, book.id))).toBe("FORBIDDEN");
    // Rules on who can respond.
    expect(await codeOf(acceptExchange(a, exA.id))).toBe("FORBIDDEN");
    const stranger = await makeReader("Stranger");
    expect(await codeOf(acceptExchange(stranger, exA.id))).toBe("NOT_FOUND");

    await acceptExchange(owner, exA.id);
    expect(await status(exA.id)).toBe("ACCEPTED");
    expect(await listingStatus(book.id)).toBe("RESERVED");
    // B's request was declined automatically and B got the credits back.
    expect(await status(exB.id)).toBe("DECLINED");
    expect(await wallet(b)).toMatchObject({ available: 500, reserved: 0 });
    expect(
      await db.notification.findFirst({ where: { userId: b.userId, type: "EXCHANGE_DECLINED" } }),
    ).toMatchObject({
      title: "This book found another reader",
    });
    // Nobody can request a reserved book.
    const c = await makeReader("Late Chitra", 500);
    expect(await codeOf(request(c, book.id))).toBe("LISTING_UNAVAILABLE");

    await confirmHandover(owner, exA.id);
    expect(await status(exA.id)).toBe("AWAITING_CONFIRMATION");
    expect(await codeOf(confirmHandover(owner, exA.id))).toBe("INVALID_STATE"); // can't confirm twice
    expect(await codeOf(cancelExchange(owner, exA.id, "changed my mind"))).toBe("INVALID_STATE"); // can't cancel after confirming
    expect(await wallet(owner)).toMatchObject({ available: 0 }); // nothing moves on one confirmation

    await confirmHandover(a, exA.id);
    expect(await status(exA.id)).toBe("COMPLETED");
    expect(await listingStatus(book.id)).toBe("EXCHANGED");
    expect(await wallet(a)).toMatchObject({ available: 200, reserved: 0, totalSpent: 300 });
    expect(await wallet(owner)).toMatchObject({ available: 300, totalEarned: 300 });
    const profiles = await db.userProfile.findMany({
      where: { userId: { in: [owner.userId, a.userId] } },
    });
    expect(profiles.map((p) => p.completedExchangeCount)).toEqual([1, 1]);
    await expectConserved([owner, a, b, c], 1500);
  });

  it("decline, withdraw and expiry all return the held credits", async () => {
    const owner = await makeReader("Owner");
    const r = await makeReader("Requester", 900);
    const [x, y, z] = [
      await makeListing(owner),
      await makeListing(owner),
      await makeListing(owner),
    ];
    const e1 = await request(r, x.id);
    const e2 = await request(r, y.id);
    const e3 = await request(r, z.id);
    expect(await wallet(r)).toMatchObject({ available: 0, reserved: 900 });

    await declineExchange(owner, e1.id);
    expect(await codeOf(withdrawExchange(owner, e2.id))).toBe("FORBIDDEN"); // only the requester withdraws
    await withdrawExchange(r, e2.id);
    expect(await expireDueExchanges(new Date(Date.now() + 30 * 86_400_000))).toBeGreaterThanOrEqual(
      1,
    );
    expect([await status(e1.id), await status(e2.id), await status(e3.id)]).toEqual([
      "DECLINED",
      "CANCELLED",
      "EXPIRED",
    ]);
    expect(await wallet(r)).toMatchObject({ available: 900, reserved: 0 });
    // Books never left the shelf.
    for (const l of [x, y, z]) expect(await listingStatus(l.id)).toBe("AVAILABLE");
    await expectConserved([owner, r], 900);
  });

  it("cancelling after acceptance frees the book and the credits", async () => {
    const owner = await makeReader("Owner");
    const r = await makeReader("Requester", 300);
    const book = await makeListing(owner);
    const ex = await request(r, book.id);
    await acceptExchange(owner, ex.id);
    expect(await codeOf(cancelExchange(r, ex.id, "x"))).toBe("OK"); // the service trusts the action's validated reason
    expect(await status(ex.id)).toBe("CANCELLED");
    expect(await listingStatus(book.id)).toBe("AVAILABLE");
    expect(await wallet(r)).toMatchObject({ available: 300, reserved: 0 });
    expect(
      (await db.userProfile.findUniqueOrThrow({ where: { userId: r.userId } })).cancellationCount,
    ).toBe(1);
  });

  it("refuses requests you can't pay for, leaving nothing behind", async () => {
    const owner = await makeReader("Owner");
    const poor = await makeReader("Short", 100);
    const book = await makeListing(owner);
    expect(await codeOf(request(poor, book.id))).toBe("INSUFFICIENT_CREDITS");
    expect(await db.exchange.count({ where: { initiatorId: poor.userId } })).toBe(0);
    expect(await wallet(poor)).toMatchObject({ available: 100, reserved: 0 });
  });

  it("pausing a book declines its open requests and returns credits", async () => {
    const owner = await makeReader("Owner");
    const r = await makeReader("Requester", 300);
    const book = await makeListing(owner);
    const ex = await request(r, book.id);
    await pauseListing(owner, book.id);
    expect(await status(ex.id)).toBe("DECLINED");
    expect(await wallet(r)).toMatchObject({ available: 300, reserved: 0 });
  });

  it("disputes freeze the exchange: no cancelling, no confirming, no auto-complete", async () => {
    const owner = await makeReader("Owner");
    const r = await makeReader("Requester", 300);
    const book = await makeListing(owner);
    const ex = await request(r, book.id);
    await acceptExchange(owner, ex.id);
    await confirmHandover(owner, ex.id);
    await openDispute(r, ex.id, "The book never arrived.");
    expect(await status(ex.id)).toBe("DISPUTED");
    expect(await codeOf(confirmHandover(r, ex.id))).toBe("INVALID_STATE");
    expect(await codeOf(cancelExchange(owner, ex.id, "x"))).toBe("INVALID_STATE");
    await db.exchange.update({
      where: { id: ex.id },
      data: { firstConfirmedAt: new Date(Date.now() - 30 * 86_400_000) },
    });
    await autoCompleteDueExchanges();
    expect(await status(ex.id)).toBe("DISPUTED");
    expect(await wallet(r)).toMatchObject({ reserved: 300 });
  });

  it("auto-completes N days after the first confirmation (decision 8.3)", async () => {
    const owner = await makeReader("Owner");
    const r = await makeReader("Silent Requester", 300);
    const book = await makeListing(owner);
    const ex = await request(r, book.id);
    await acceptExchange(owner, ex.id);
    await confirmHandover(owner, ex.id);
    await autoCompleteDueExchanges(); // too early
    expect(await status(ex.id)).toBe("AWAITING_CONFIRMATION");
    await db.exchange.update({
      where: { id: ex.id },
      data: { firstConfirmedAt: new Date(Date.now() - 8 * 86_400_000) },
    });
    await autoCompleteDueExchanges();
    expect(await status(ex.id)).toBe("COMPLETED");
    expect(await wallet(owner)).toMatchObject({ available: 300 });
    expect(
      await db.exchangeEvent.count({ where: { exchangeId: ex.id, type: "AUTO_COMPLETED" } }),
    ).toBe(1);
  });
});

describe("races", () => {
  it("two accepts on the same book at once: exactly one wins", async () => {
    const owner = await makeReader("Owner");
    const a = await makeReader("A", 300);
    const b = await makeReader("B", 300);
    const book = await makeListing(owner);
    const [ea, eb] = [await request(a, book.id), await request(b, book.id)];
    const results = await Promise.all(
      [acceptExchange(owner, ea.id), acceptExchange(owner, eb.id)].map(codeOf),
    );
    expect(results.filter((r) => r === "OK")).toHaveLength(1);
    const statuses = [await status(ea.id), await status(eb.id)].sort();
    expect(statuses).toEqual(["ACCEPTED", "DECLINED"]);
    const ws = [await wallet(a), await wallet(b)];
    expect(ws.map((w) => w.reserved).sort()).toEqual([0, 300]);
    await expectConserved([owner, a, b], 600);
  });

  it("accept vs withdraw at the same moment: one wins and credits match the winner", async () => {
    for (let i = 0; i < 4; i++) {
      const owner = await makeReader("Owner");
      const r = await makeReader("R", 300);
      const book = await makeListing(owner);
      const ex = await request(r, book.id);
      await Promise.all([codeOf(acceptExchange(owner, ex.id)), codeOf(withdrawExchange(r, ex.id))]);
      const s = await status(ex.id);
      expect(["ACCEPTED", "CANCELLED"]).toContain(s);
      expect((await wallet(r)).reserved).toBe(s === "ACCEPTED" ? 300 : 0);
      expect(await listingStatus(book.id)).toBe(s === "ACCEPTED" ? "RESERVED" : "AVAILABLE");
    }
  });

  it("both confirm at the same time: completes once, pays once", async () => {
    for (let i = 0; i < 4; i++) {
      const owner = await makeReader("Owner");
      const r = await makeReader("R", 300);
      const book = await makeListing(owner);
      const ex = await request(r, book.id);
      await acceptExchange(owner, ex.id);
      const results = await Promise.all(
        [confirmHandover(owner, ex.id), confirmHandover(r, ex.id)].map(codeOf),
      );
      // Either both land (one waits, one completes) or one loses the race and can simply retry.
      if (results.includes("INVALID_STATE")) {
        const loser = results[0] === "INVALID_STATE" ? owner : r;
        await confirmHandover(loser, ex.id);
      }
      expect(await status(ex.id)).toBe("COMPLETED");
      expect(await wallet(owner)).toMatchObject({ available: 300, totalEarned: 300 });
      expect(await db.walletTransaction.count({ where: { exchangeId: ex.id, type: "EARN" } })).toBe(
        1,
      );
      await expectConserved([owner, r], 300);
    }
  });

  it("a double-click on confirm counts once", async () => {
    const owner = await makeReader("Owner");
    const r = await makeReader("R", 300);
    const book = await makeListing(owner);
    const ex = await request(r, book.id);
    await acceptExchange(owner, ex.id);
    const results = await Promise.all([1, 2, 3].map(() => codeOf(confirmHandover(owner, ex.id))));
    expect(results.filter((x) => x === "OK")).toHaveLength(1);
    expect(await status(ex.id)).toBe("AWAITING_CONFIRMATION");
  });

  it("cancel vs confirm at the same moment never leaves money or books half-moved", async () => {
    for (let i = 0; i < 4; i++) {
      const owner = await makeReader("Owner");
      const r = await makeReader("R", 300);
      const book = await makeListing(owner);
      const ex = await request(r, book.id);
      await acceptExchange(owner, ex.id);
      await Promise.all([
        codeOf(cancelExchange(r, ex.id, "can't make it")),
        codeOf(confirmHandover(owner, ex.id)),
      ]);
      const s = await status(ex.id);
      const l = await listingStatus(book.id);
      if (s === "CANCELLED") {
        expect(l).toBe("AVAILABLE");
        expect((await wallet(r)).reserved).toBe(0);
      } else {
        expect(s).toBe("AWAITING_CONFIRMATION");
        expect(l).toBe("RESERVED");
        expect((await wallet(r)).reserved).toBe(300);
      }
      await expectConserved([owner, r], 300);
    }
  });

  it("many readers request while the owner accepts: one exchange, everyone else refunded", async () => {
    const owner = await makeReader("Popular Owner");
    const readers = await Promise.all(
      Array.from({ length: 6 }, (_, i) => makeReader(`R${i}`, 300)),
    );
    const book = await makeListing(owner);
    const first = await request(readers[0]!, book.id);
    await Promise.all([
      codeOf(acceptExchange(owner, first.id)),
      ...readers.slice(1).map((r) => codeOf(request(r, book.id))),
    ]);
    // Any request that slipped in before the accept was auto-declined.
    const open = await db.exchange.count({
      where: { listingId: book.id, status: { in: ["REQUESTED"] } },
    });
    expect(open).toBe(0);
    const reserved = (await Promise.all(readers.map(wallet))).map((w) => w.reserved);
    expect(reserved.filter((x) => x === 300)).toHaveLength(1);
    await expectConserved([owner, ...readers], 1800);
  });
});

describe("direct swaps", () => {
  it("needs a mutual match, reserves both books on accept, and moves no credits", async () => {
    const a = await makeReader("Swapper A", 100);
    const b = await makeReader("Swapper B", 100);
    const tag = Math.random().toString(36).slice(2, 8);
    const aBook = await makeListing(a, { title: `Atomic Habits ${tag}`, author: "James Clear" });
    const bBook = await makeListing(b, { title: `Deep Work ${tag}`, author: "Cal Newport" });

    // No match yet.
    expect(
      await codeOf(proposeDirectExchange(a, { myListingId: aBook.id, theirListingId: bBook.id })),
    ).toBe("FORBIDDEN");
    await addWish(a, { title: `Deep Work ${tag}`, author: "" });
    await addWish(b, { title: `Atomic Habits ${tag}`, author: "" });

    // A third reader's credit request on B's book gets auto-declined when the swap is accepted.
    const c = await makeReader("C", 300);
    const ec = await request(c, bBook.id);

    const ex = await proposeDirectExchange(a, { myListingId: aBook.id, theirListingId: bBook.id });
    expect(await codeOf(acceptExchange(a, ex.id))).toBe("FORBIDDEN"); // only the recipient accepts
    await acceptExchange(b, ex.id);
    expect([await listingStatus(aBook.id), await listingStatus(bBook.id)]).toEqual([
      "RESERVED",
      "RESERVED",
    ]);
    expect(await status(ec.id)).toBe("DECLINED");
    expect(await wallet(c)).toMatchObject({ available: 300, reserved: 0 });

    await confirmHandover(a, ex.id);
    await confirmHandover(b, ex.id);
    expect(await status(ex.id)).toBe("COMPLETED");
    expect([await listingStatus(aBook.id), await listingStatus(bBook.id)]).toEqual([
      "EXCHANGED",
      "EXCHANGED",
    ]);
    expect(await db.walletTransaction.count({ where: { exchangeId: ex.id } })).toBe(0);
    expect([(await wallet(a)).available, (await wallet(b)).available]).toEqual([100, 100]);
  });

  it("cancelling a swap returns both books to the shelf", async () => {
    const a = await makeReader("A");
    const b = await makeReader("B");
    const tag = Math.random().toString(36).slice(2, 8);
    const aBook = await makeListing(a, { title: `Sapiens ${tag}`, author: "Harari" });
    const bBook = await makeListing(b, { title: `Ikigai ${tag}`, author: "Garcia" });
    await addWish(a, { title: `Ikigai ${tag}`, author: "" });
    await addWish(b, { title: `Sapiens ${tag}`, author: "" });
    const ex = await proposeDirectExchange(a, { myListingId: aBook.id, theirListingId: bBook.id });
    await acceptExchange(b, ex.id);
    await cancelExchange(a, ex.id, "Plans changed");
    expect([await listingStatus(aBook.id), await listingStatus(bBook.id)]).toEqual([
      "AVAILABLE",
      "AVAILABLE",
    ]);
  });
});
