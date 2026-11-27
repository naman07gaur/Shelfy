import "../helpers/email-capture";
import { describe, expect, it } from "vitest";
import { db } from "@/server/infra/db";
import { createProfileForUser } from "@/server/services/profiles";
import { makeExchangeRow, makeListing, makeReader } from "../helpers/fixtures";
import { ServiceError } from "@/server/services/errors";
import {
  adminAdjust,
  getWallet,
  grant,
  grantStarterCredits,
  listWalletHistory,
  reconcileWallets,
  release,
  reserve,
  settle,
} from "@/server/services/wallet";

const run = Math.random().toString(36).slice(2, 10);
let n = 0;
const key = (k: string) => `${run}:${k}:${n++}`;

async function reader(verified = true) {
  const u = await db.user.create({
    data: { name: "Wallet Reader", email: `w${n++}-${run}@example.test`, emailVerified: verified },
  });
  await createProfileForUser(u.id, u.name); // also creates the wallet
  return u.id;
}

/** Real exchange ids (the ledger's exchangeId is a foreign key). */
let exOwner: { userId: string } | null = null;
let exListing: string | null = null;
async function exchangeId(initiator: string) {
  exOwner ??= await makeReader("Exchange Owner");
  exListing ??= (await makeListing(exOwner)).id;
  return (await makeExchangeRow(initiator, exListing, exOwner.userId)).id;
}

async function codeOf(p: Promise<unknown>) {
  try {
    await p;
    return "NO_ERROR";
  } catch (e) {
    if (e instanceof ServiceError) return e.code;
    return `RAW:${e instanceof Error ? e.message.slice(0, 80) : String(e)}`;
  }
}

describe("database guarantees", () => {
  it("rejects any direct balance change, ledger edit or deletion", async () => {
    const u = await reader();
    await grant(u, 100, key("g"), "test");
    await expect(
      db.wallet.update({ where: { userId: u }, data: { available: 1_000_000 } }),
    ).rejects.toThrow(/only through WalletTransaction/);
    const tx = await db.walletTransaction.findFirstOrThrow({ where: { walletUserId: u } });
    await expect(
      db.walletTransaction.update({ where: { id: tx.id }, data: { description: "x" } }),
    ).rejects.toThrow(/append-only/);
    await expect(db.walletTransaction.delete({ where: { id: tx.id } })).rejects.toThrow(
      /append-only/,
    );
    await expect(db.wallet.delete({ where: { userId: u } })).rejects.toThrow();
    expect(await getWallet(u)).toMatchObject({ available: 100, reserved: 0 });
  });

  it("rejects entries whose deltas don't match their type", async () => {
    const u = await reader();
    await expect(
      db.$executeRaw`INSERT INTO "WalletTransaction" ("id","walletUserId","type","availableDelta","reservedDelta","availableAfter","reservedAfter","description","idempotencyKey")
        VALUES (${key("bad")}, ${u}, 'EARN', 50, 50, 0, 0, 'bad', ${key("bad")})`,
    ).rejects.toThrow(/delta_shape/);
    await expect(
      db.$executeRaw`INSERT INTO "WalletTransaction" ("id","walletUserId","type","availableDelta","reservedDelta","availableAfter","reservedAfter","description","idempotencyKey")
        VALUES (${key("p")}, ${u}, 'PURCHASE', 90, 0, 0, 0, 'no payment ref', ${key("p")})`,
    ).rejects.toThrow(/purchase_has_ref/);
    expect(await getWallet(u)).toMatchObject({ available: 0 });
  });

  it("only accepts whole, non-zero credit amounts", async () => {
    const u = await reader();
    await expect(grant(u, 10.5, key("f"), "x")).rejects.toThrow(/whole numbers/);
    await expect(grant(u, 0, key("z"), "x")).rejects.toThrow();
    await expect(grant(u, -5, key("n"), "x")).rejects.toThrow();
  });
});

describe("reserve / release / settle", () => {
  it("holds, releases and spends, with after-balances on every entry", async () => {
    const payer = await reader();
    const payee = await reader();
    await grant(payer, 550, key("g"), "seed");
    await reserve(payer, 300, key("r"), "Held for a request");
    expect(await getWallet(payer)).toMatchObject({ available: 250, reserved: 300 });

    await expect(codeOf(release(payer, 301, key("over"), "too much"))).resolves.toBe(
      "INVALID_STATE",
    );

    const exId = await exchangeId(payer);
    await reserve(payer, 250, `exchange:${exId}:reserve`, "Held: Deep Work", exId);
    await settle({
      payerId: payer,
      payeeId: payee,
      amount: 250,
      exchangeId: exId,
      spendDescription: "Book received: Deep Work",
      earnDescription: "Book given: Deep Work",
    });
    expect(await getWallet(payer)).toMatchObject({ available: 0, reserved: 300, totalSpent: 250 });
    expect(await getWallet(payee)).toMatchObject({ available: 250, reserved: 0, totalEarned: 250 });

    // Settling twice (a retried request) moves nothing.
    await settle({
      payerId: payer,
      payeeId: payee,
      amount: 250,
      exchangeId: exId,
      spendDescription: "x",
      earnDescription: "y",
    });
    expect(await getWallet(payee)).toMatchObject({ available: 250 });
    expect(await reconcileWallets()).toEqual([]);
  });

  it("can't overdraw when many reservations race", async () => {
    const u = await reader();
    await grant(u, 150, key("g"), "seed");
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => codeOf(reserve(u, 50, key(`race${i}`), "race"))),
    );
    expect(results.filter((r) => r === "NO_ERROR")).toHaveLength(3);
    expect(results.filter((r) => r === "INSUFFICIENT_CREDITS")).toHaveLength(7);
    expect(await getWallet(u)).toMatchObject({ available: 0, reserved: 150 });
  });

  it("treats a repeated idempotency key as a no-op, even concurrently", async () => {
    const u = await reader();
    await grant(u, 100, key("g"), "seed");
    const k = key("same");
    const results = await Promise.all(Array.from({ length: 6 }, () => reserve(u, 40, k, "once")));
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(new Set(results.map((r) => r.entry.id)).size).toBe(1);
    expect(await getWallet(u)).toMatchObject({ available: 60, reserved: 40 });
  });

  it("refuses to reuse a key for a different entry", async () => {
    const u = await reader();
    await grant(u, 100, key("g"), "seed");
    const k = key("k");
    await reserve(u, 10, k, "a");
    expect(await codeOf(reserve(u, 20, k, "b"))).toBe("INTERNAL");
  });
});

describe("starter credits", () => {
  it("grants once after verification, with one notification", async () => {
    const u = await reader(true);
    const amount = (
      await db.platformConfig.findUniqueOrThrow({ where: { key: "wallet.starterCredits" } })
    ).value;
    expect(await grantStarterCredits(u)).toEqual({ granted: amount });
    expect(await grantStarterCredits(u)).toEqual({ granted: 0 });
    expect(await getWallet(u)).toMatchObject({ available: amount });
    expect(await db.notification.count({ where: { userId: u, type: "CREDITS_RECEIVED" } })).toBe(1);
    const history = await listWalletHistory(u);
    expect(history.items[0]).toMatchObject({ label: "Welcome credits", amount, tone: "in" });
  });

  it("gives nothing to unverified or suspended readers", async () => {
    const unverified = await reader(false);
    expect(await grantStarterCredits(unverified)).toEqual({ granted: 0 });
    const suspended = await reader(true);
    await db.user.update({ where: { id: suspended }, data: { status: "SUSPENDED" } });
    expect(await grantStarterCredits(suspended)).toEqual({ granted: 0 });
    expect((await getWallet(unverified)).available + (await getWallet(suspended)).available).toBe(
      0,
    );
  });
});

describe("reconciliation under load", () => {
  it("balances always equal the ledger, and credits are conserved, after random concurrent operations", async () => {
    const users = await Promise.all(Array.from({ length: 4 }, () => reader()));
    let injected = 0;
    for (const u of users) {
      await grant(u, 400, key("seed"), "seed");
      injected += 400;
    }
    // Deterministic pseudo-random sequence so a failure can be replayed.
    let seed = 42;
    const rand = (max: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % max);

    await exchangeId(users[0]!); // create the shared owner + listing once, before going concurrent
    const ops: (() => Promise<unknown>)[] = [];
    for (let i = 0; i < 160; i++) {
      const u = users[rand(users.length)]!;
      const v = users[(users.indexOf(u) + 1 + rand(users.length - 1)) % users.length]!;
      const amount = 10 * (1 + rand(15));
      const exchangeIdP = exchangeId(u);
      switch (rand(5)) {
        case 0:
          ops.push(() => reserve(u, amount, key("r"), "r"));
          break;
        case 1: // hold then release
          ops.push(async () => {
            const exchangeId = await exchangeIdP;
            await reserve(u, amount, `exchange:${exchangeId}:reserve`, "h", exchangeId);
            await release(u, amount, `exchange:${exchangeId}:release`, "rel", exchangeId);
          });
          break;
        case 2: // hold then settle to someone else
          ops.push(async () => {
            const exchangeId = await exchangeIdP;
            await reserve(u, amount, `exchange:${exchangeId}:reserve`, "h", exchangeId);
            await settle({
              payerId: u,
              payeeId: v,
              amount,
              exchangeId,
              spendDescription: "s",
              earnDescription: "e",
            });
          });
          break;
        case 3: // admin credit (new credits enter the system)
          ops.push(async () => {
            await adminAdjust(u, amount, key("adj"), "adj", null);
            injected += amount;
          });
          break;
        default: // duplicate retry of a previous key
          ops.push(() => grant(u, 5, `${run}:dup:${rand(5)}:${u}`, "dup"));
      }
    }
    // Run in concurrent batches; insufficient-credit failures are expected and fine.
    for (let i = 0; i < ops.length; i += 16) {
      await Promise.all(
        ops.slice(i, i + 16).map((op) =>
          op().catch((e) => {
            if (!(e instanceof ServiceError) || e.code !== "INSUFFICIENT_CREDITS") throw e;
          }),
        ),
      );
    }
    const dupGrants = await db.walletTransaction.aggregate({
      where: { walletUserId: { in: users }, idempotencyKey: { contains: `${run}:dup:` } },
      _sum: { availableDelta: true },
    });
    injected += dupGrants._sum.availableDelta ?? 0;

    expect(await reconcileWallets()).toEqual([]);
    const wallets = await db.wallet.findMany({ where: { userId: { in: users } } });
    for (const w of wallets) {
      expect(w.available).toBeGreaterThanOrEqual(0);
      expect(w.reserved).toBeGreaterThanOrEqual(0);
    }
    const held = wallets.reduce((s, w) => s + w.available + w.reserved, 0);
    expect(held).toBe(injected); // settling moves credits; it never creates or destroys them
  });
});
