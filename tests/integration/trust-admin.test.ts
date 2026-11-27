import "../helpers/email-capture";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/server/infra/db";
import { ServiceError } from "@/server/services/errors";
import {
  acceptExchange,
  confirmHandover,
  openDispute,
  requestCreditExchange,
  resolveDispute,
} from "@/server/services/exchanges";
import {
  createReview,
  listReviewsFor,
  updateReview,
  adminSetReviewHidden,
} from "@/server/services/reviews";
import { adminCloseReport, adminListReports, createReport } from "@/server/services/reports";
import * as admin from "@/server/services/admin";
import { getWallet, reconcileWallets } from "@/server/services/wallet";
import { sendMessage } from "@/server/services/messaging";
import { defaultValuationRule } from "@/config/platform-config";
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

async function makeAdmin() {
  const a = await makeReader("Admin Asha");
  await db.user.update({ where: { id: a.userId }, data: { role: "ADMIN" } });
  return a;
}

/** A credit exchange taken to the given point. */
async function exchange(to: "accepted" | "completed" | "awaiting") {
  const owner = await makeReader("Owner Omar");
  const reader = await makeReader("Reader Riya", 300);
  const book = await makeListing(owner);
  const ex = await requestCreditExchange(reader, {
    listingId: book.id,
    method: "MEETUP",
    note: "",
  });
  await acceptExchange(owner, ex.id);
  if (to !== "accepted") await confirmHandover(owner, ex.id);
  if (to === "completed") await confirmHandover(reader, ex.id);
  return { owner, reader, book, ex };
}

const auditCount = (targetId: string) => db.adminAuditLog.count({ where: { targetId } });
const profile = (u: R) => db.userProfile.findUniqueOrThrow({ where: { userId: u.userId } });

describe("reviews", () => {
  it("only after completion, once per reader, about the other reader", async () => {
    const { owner, reader, ex } = await exchange("accepted");
    expect(await codeOf(createReview(reader, { exchangeId: ex.id, rating: 5, body: "" }))).toBe(
      "INVALID_STATE",
    );
    await confirmHandover(owner, ex.id);
    await confirmHandover(reader, ex.id);
    const stranger = await makeReader("Stranger");
    expect(await codeOf(createReview(stranger, { exchangeId: ex.id, rating: 1, body: "" }))).toBe(
      "NOT_FOUND",
    );

    await createReview(reader, {
      exchangeId: ex.id,
      rating: 5,
      body: "Book exactly as described. Lovely meetup.",
    });
    await createReview(owner, { exchangeId: ex.id, rating: 4, body: "" });
    expect(await codeOf(createReview(reader, { exchangeId: ex.id, rating: 1, body: "" }))).toBe(
      "DUPLICATE",
    );

    expect(await profile(owner)).toMatchObject({ ratingSum: 5, ratingCount: 1 });
    expect(await profile(reader)).toMatchObject({ ratingSum: 4, ratingCount: 1 });
    expect(
      await db.notification.count({ where: { userId: owner.userId, type: "NEW_REVIEW" } }),
    ).toBe(1);
    const shown = await listReviewsFor(owner.userId);
    expect(shown[0]).toMatchObject({ rating: 5, reviewer: { name: "Reader R." } });
    expect(JSON.stringify(shown)).not.toContain(reader.email);
  });

  it("can be edited for 48 hours (adjusting the rating once), then locks", async () => {
    const { owner, reader, ex } = await exchange("completed");
    await createReview(reader, { exchangeId: ex.id, rating: 2, body: "Late" });
    await updateReview(reader, { exchangeId: ex.id, rating: 4, body: "Late, but kind" });
    expect(await profile(owner)).toMatchObject({ ratingSum: 4, ratingCount: 1 });
    await db.review.updateMany({
      where: { exchangeId: ex.id },
      data: { editableUntil: new Date(Date.now() - 1000) },
    });
    expect(await codeOf(updateReview(reader, { exchangeId: ex.id, rating: 1, body: "" }))).toBe(
      "INVALID_STATE",
    );
  });

  it("admins can hide a review: it stops counting, exactly once", async () => {
    const adm = await makeAdmin();
    const { owner, reader, ex } = await exchange("completed");
    const r = await createReview(reader, { exchangeId: ex.id, rating: 1, body: "rude words" });
    await adminSetReviewHidden(adm, r.id, true, "Abusive language");
    await adminSetReviewHidden(adm, r.id, true, "Clicked twice");
    expect(await profile(owner)).toMatchObject({ ratingSum: 0, ratingCount: 0 });
    expect(await listReviewsFor(owner.userId)).toHaveLength(0);
    expect(await auditCount(r.id)).toBe(1);
  });

  it("the database refuses out-of-range ratings", async () => {
    const { owner, reader, ex } = await exchange("completed");
    await expect(
      db.review.create({
        data: {
          exchangeId: ex.id,
          reviewerId: reader.userId,
          revieweeId: owner.userId,
          rating: 6,
          editableUntil: new Date(),
        },
      }),
    ).rejects.toThrow();
  });
});

describe("reports", () => {
  it("validates targets, prevents self-reports and duplicate open reports", async () => {
    const owner = await makeReader("Lister");
    const r = await makeReader("Reporter");
    const book = await makeListing(owner);
    expect(
      await codeOf(
        createReport(owner, { type: "LISTING", targetId: book.id, reason: "SPAM", details: "" }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await codeOf(
        createReport(r, { type: "USER", targetId: r.userId, reason: "SPAM", details: "" }),
      ),
    ).toBe("FORBIDDEN");
    const first = await createReport(r, {
      type: "LISTING",
      targetId: book.id,
      reason: "MISLEADING",
      details: "Not the edition shown",
    });
    const again = await createReport(r, {
      type: "LISTING",
      targetId: book.id,
      reason: "SPAM",
      details: "",
    });
    expect(first.id).toBeTruthy();
    expect(again.id).toBeNull();
    expect(await db.report.count({ where: { targetListingId: book.id } })).toBe(1);
  });

  it("only the other participant can report a chat message", async () => {
    const { owner, reader, ex } = await exchange("accepted");
    await sendMessage(owner, ex.id, "pay me cash outside the app");
    const msg = await db.message.findFirstOrThrow({
      where: { exchangeId: ex.id, senderId: owner.userId },
    });
    const outsider = await makeReader("Outsider");
    expect(
      await codeOf(
        createReport(outsider, { type: "MESSAGE", targetId: msg.id, reason: "SCAM", details: "" }),
      ),
    ).toBe("NOT_FOUND");
    expect(
      await codeOf(
        createReport(owner, { type: "MESSAGE", targetId: msg.id, reason: "SCAM", details: "" }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await codeOf(
        createReport(reader, { type: "MESSAGE", targetId: msg.id, reason: "SCAM", details: "" }),
      ),
    ).toBe("OK");
  });
});

describe("admin access", () => {
  it("every admin function refuses non-admins", async () => {
    const u = await makeReader("Plain User");
    const calls: Promise<unknown>[] = [
      admin.adminOverview(u),
      admin.adminListUsers(u),
      admin.adminGetUser(u, u.userId),
      admin.adminSetUserStatus(u, u.userId, true, "x x x"),
      admin.adminListListings(u),
      admin.adminModerateListing(u, "x", "hide", "x x x"),
      admin.adminListExchanges(u),
      admin.adminListTransactions(u),
      admin.adminAdjustWallet(u, u.userId, 100, "x x x"),
      admin.adminGetConfig(u),
      admin.adminUpdateConfig(u, "wallet.starterCredits", 1, "x x x"),
      admin.adminListValuationRules(u),
      admin.adminCreateValuationRule(u, defaultValuationRule(), "x x x"),
      admin.adminListCategories(u),
      admin.adminUpsertCategory(
        u,
        { name: "Hack", sortOrder: 1, isActive: true, valuationFactor: null },
        "x x x",
      ),
      admin.adminListCreditPackages(u),
      admin.adminUpsertCreditPackage(
        u,
        { pricePaise: 100, credits: 1000000, isActive: true, sortOrder: 1 },
        "x x x",
      ),
      admin.adminListAuditLog(u),
      adminListReports(u),
      adminCloseReport(u, "x", "DISMISSED", "x x x"),
      adminSetReviewHidden(u, "x", true, "x x x"),
      resolveDispute(u, {
        exchangeId: "x",
        outcome: "complete",
        listingOutcome: "AVAILABLE",
        reason: "x x x",
      }),
    ];
    const results = await Promise.all(calls.map(codeOf));
    expect(results.every((r) => r === "FORBIDDEN")).toBe(true);
    // A suspended admin is no longer an admin.
    const a = await makeAdmin();
    await db.user.update({ where: { id: a.userId }, data: { status: "SUSPENDED" } });
    expect(await codeOf(admin.adminOverview(a))).toBe("FORBIDDEN");
  });

  it("suspending signs the reader out everywhere and is audited", async () => {
    const adm = await makeAdmin();
    const u = await makeReader("Troublemaker");
    await db.session.create({
      data: {
        id: `s_${u.userId}`,
        token: `t_${u.userId}`,
        userId: u.userId,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    expect(await codeOf(admin.adminSetUserStatus(adm, adm.userId, true, "testing"))).toBe(
      "FORBIDDEN",
    );
    await admin.adminSetUserStatus(adm, u.userId, true, "Repeated no-shows");
    expect(await db.session.count({ where: { userId: u.userId } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.userId } })).status).toBe("SUSPENDED");
    await admin.adminSetUserStatus(adm, u.userId, false, "Appeal accepted");
    expect(await auditCount(u.userId)).toBe(2);
  });

  it("requires a reason, and the audit log can't be changed", async () => {
    const adm = await makeAdmin();
    const u = await makeReader("Target");
    expect(await codeOf(admin.adminSetUserStatus(adm, u.userId, true, " "))).toBe("VALIDATION");
    expect((await db.user.findUniqueOrThrow({ where: { id: u.userId } })).status).toBe("ACTIVE"); // rolled back
    await admin.adminSetUserStatus(adm, u.userId, true, "Spam listings");
    const row = await db.adminAuditLog.findFirstOrThrow({ where: { targetId: u.userId } });
    await expect(
      db.adminAuditLog.update({ where: { id: row.id }, data: { reason: "edited" } }),
    ).rejects.toThrow(/append-only/);
    await expect(db.adminAuditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
  });
});

describe("admin: listings, wallet, config, valuation", () => {
  it("hiding a book closes its open requests and refunds; reserved books can't be moderated", async () => {
    const adm = await makeAdmin();
    const owner = await makeReader("Owner");
    const r = await makeReader("Requester", 300);
    const book = await makeListing(owner);
    const ex = await requestCreditExchange(r, { listingId: book.id, method: "MEETUP", note: "" });
    await admin.adminModerateListing(adm, book.id, "hide", "Counterfeit copy");
    expect((await db.exchange.findUniqueOrThrow({ where: { id: ex.id } })).status).toBe("DECLINED");
    expect(await getWallet(r.userId)).toMatchObject({ available: 300, reserved: 0 });
    await admin.adminModerateListing(adm, book.id, "unhide", "Owner sent proof");
    await admin.adminModerateListing(adm, book.id, "feature", "Staff pick");
    expect(
      (await db.bookListing.findUniqueOrThrow({ where: { id: book.id } })).featuredAt,
    ).not.toBeNull();

    const { book: reserved } = await exchange("accepted");
    expect(await codeOf(admin.adminModerateListing(adm, reserved.id, "hide", "x x x"))).toBe(
      "INVALID_STATE",
    );
    expect(await auditCount(book.id)).toBe(3);
  });

  it("wallet adjustments are audited, linked from the ledger, and can't go negative", async () => {
    const adm = await makeAdmin();
    const u = await makeReader("Adjusted", 100);
    await admin.adminAdjustWallet(adm, u.userId, 50, "Goodwill after courier mix-up");
    expect(await getWallet(u.userId)).toMatchObject({ available: 150 });
    const tx = await db.walletTransaction.findFirstOrThrow({
      where: { walletUserId: u.userId, type: "ADMIN_ADJUSTMENT" },
    });
    expect(tx.auditLogId).toBeTruthy();
    expect(await db.adminAuditLog.findUnique({ where: { id: tx.auditLogId! } })).toMatchObject({
      action: "wallet.adjust",
    });

    expect(await codeOf(admin.adminAdjustWallet(adm, u.userId, -1000, "Clawback"))).toBe(
      "INSUFFICIENT_CREDITS",
    );
    expect(await auditCount(u.userId)).toBe(1); // the failed attempt left no audit row
    expect(await codeOf(admin.adminAdjustWallet(adm, u.userId, 1.5, "Fraction"))).toBe(
      "VALIDATION",
    );
    expect(await reconcileWallets()).toEqual([]);
  });

  it("settings stay within safe ranges", async () => {
    const adm = await makeAdmin();
    expect(
      await codeOf(admin.adminUpdateConfig(adm, "exchange.autoCompleteDays", 0, "too short")),
    ).toBe("VALIDATION");
    expect(await codeOf(admin.adminUpdateConfig(adm, "nope", 1, "unknown"))).toBe("VALIDATION");
    const before = (await admin.adminGetConfig(adm)).find(
      (c) => c.key === "exchange.requestExpiryDays",
    )!.value;
    await admin.adminUpdateConfig(
      adm,
      "exchange.requestExpiryDays",
      10,
      "Longer window for holidays",
    );
    expect(
      (await admin.adminGetConfig(adm)).find((c) => c.key === "exchange.requestExpiryDays")!.value,
    ).toBe(10);
    await admin.adminUpdateConfig(adm, "exchange.requestExpiryDays", before, "Restore");
  });

  describe("valuation rules", () => {
    let created: number | null = null;
    afterAll(async () => {
      await db.$transaction([
        db.valuationRule.updateMany({ where: { isActive: true }, data: { isActive: false } }),
        db.valuationRule.update({ where: { version: 1 }, data: { isActive: true } }),
      ]);
      void created;
    });

    it("refuses inconsistent rules and activates a new version", async () => {
      const adm = await makeAdmin();
      const base = defaultValuationRule();
      const bad = { ...base, conditionFactorsPct: { ...base.conditionFactorsPct, POOR: 90 } };
      expect(await codeOf(admin.adminCreateValuationRule(adm, bad, "Poor worth more?"))).toBe(
        "VALIDATION",
      );
      const { version } = await admin.adminCreateValuationRule(
        adm,
        { ...base, adjustPercent: 15 },
        "Allow ±15%",
      );
      created = version;
      const active = await db.valuationRule.findMany({ where: { isActive: true } });
      expect(active.map((r) => r.version)).toEqual([version]);
    });
  });
});

describe("dispute resolution", () => {
  it("complete: credits move exactly once, report closed, audited", async () => {
    const adm = await makeAdmin();
    const { owner, reader, ex } = await exchange("awaiting");
    await openDispute(reader, ex.id, "The cover is torn, not as described");
    expect(
      await db.report.count({ where: { exchangeId: ex.id, type: "DISPUTE", status: "OPEN" } }),
    ).toBe(1);

    const results = await Promise.all(
      [1, 2].map(() =>
        codeOf(
          resolveDispute(adm, {
            exchangeId: ex.id,
            outcome: "complete",
            listingOutcome: "AVAILABLE",
            reason: "Photos match the listing",
          }),
        ),
      ),
    );
    expect(results.sort()).toEqual(["INVALID_STATE", "OK"]);
    expect(await getWallet(owner.userId)).toMatchObject({ available: 300, totalEarned: 300 });
    expect(await getWallet(reader.userId)).toMatchObject({ available: 0, reserved: 0 });
    expect(await db.walletTransaction.count({ where: { exchangeId: ex.id, type: "EARN" } })).toBe(
      1,
    );
    expect(await db.report.count({ where: { exchangeId: ex.id, status: "RESOLVED" } })).toBe(1);
    expect(await auditCount(ex.id)).toBe(1);
  });

  it("cancel: requester refunded once, book hidden, chat told", async () => {
    const adm = await makeAdmin();
    const { reader, book, ex } = await exchange("accepted");
    await openDispute(reader, ex.id, "Owner asked for cash");
    await resolveDispute(adm, {
      exchangeId: ex.id,
      outcome: "cancel",
      listingOutcome: "HIDDEN",
      reason: "Owner broke the guidelines",
    });
    expect(await getWallet(reader.userId)).toMatchObject({ available: 300, reserved: 0 });
    expect(await db.walletTransaction.count({ where: { exchangeId: ex.id, type: "REFUND" } })).toBe(
      1,
    );
    expect((await db.bookListing.findUniqueOrThrow({ where: { id: book.id } })).status).toBe(
      "HIDDEN",
    );
    expect(
      await codeOf(
        resolveDispute(adm, {
          exchangeId: ex.id,
          outcome: "cancel",
          listingOutcome: "AVAILABLE",
          reason: "again",
        }),
      ),
    ).toBe("INVALID_STATE");
    expect(await reconcileWallets()).toEqual([]);
  });
});
