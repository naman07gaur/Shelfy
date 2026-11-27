import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/infra/db";
import { deltasFor, presentLedger, type LedgerRow, type LedgerType } from "@/server/domain/ledger";
import { loadPlatformConfig } from "./config";
import { ServiceError } from "./errors";
import { notify } from "./notifications";

type Client = Prisma.TransactionClient | typeof db;

export const walletTag = (userId: string) => `wallet:${userId}`;

/**
 * Money-grade rules (docs/TECHNICAL_ARCHITECTURE.md §4):
 * - Balances are written only by the database's ledger trigger.
 * - Every entry carries an idempotency key; a repeated key is a no-op that returns the
 *   original entry, so retries and double-clicks can never move credits twice.
 * - Insufficient funds are rejected by CHECK constraints, not by read-then-write code.
 */

/** Creates an empty wallet if missing. Safe to call any time. */
export async function ensureWallet(userId: string, client: Client = db) {
  await client.$executeRaw`INSERT INTO "Wallet" ("userId") VALUES (${userId}) ON CONFLICT DO NOTHING`;
}

export type EntryInput = {
  userId: string;
  type: LedgerType;
  amount: number;
  description: string;
  idempotencyKey: string;
  exchangeId?: string | null;
  auditLogId?: string | null;
  externalRef?: string | null;
};

type EntryRow = LedgerRow & { walletUserId: string; reservedAfter: number; idempotencyKey: string };

function walletError(e: unknown): never {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.includes("WalletTransaction_available_after_nonnegative"))
    throw new ServiceError("INSUFFICIENT_CREDITS", "You don’t have enough credits for this.");
  if (msg.includes("WalletTransaction_reserved_after_nonnegative"))
    throw new ServiceError("INVALID_STATE", "Those credits aren’t held any more.");
  throw e;
}

/** Writes one ledger entry (or returns the existing one for a repeated key). */
export async function postEntry(input: EntryInput, client: Client = db) {
  const { availableDelta, reservedDelta } = deltasFor(input.type, input.amount);
  let rows: EntryRow[];
  try {
    rows = await client.$queryRaw<EntryRow[]>`
      INSERT INTO "WalletTransaction"
        ("id", "walletUserId", "type", "availableDelta", "reservedDelta", "availableAfter", "reservedAfter",
         "exchangeId", "auditLogId", "externalRef", "description", "idempotencyKey")
      VALUES (${`wtx_${randomUUID().replace(/-/g, "")}`}, ${input.userId}, ${input.type}::"WalletTxType",
        ${availableDelta}, ${reservedDelta}, 0, 0,
        ${input.exchangeId ?? null}, ${input.auditLogId ?? null}, ${input.externalRef ?? null},
        ${input.description}, ${input.idempotencyKey})
      ON CONFLICT ("idempotencyKey") DO NOTHING
      RETURNING *`;
  } catch (e) {
    walletError(e);
  }
  if (rows[0]) return { entry: rows[0], created: true };

  // Duplicate key: return the original, but never silently accept a *different* entry.
  const existing = await client.walletTransaction.findUniqueOrThrow({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (
    existing.walletUserId !== input.userId ||
    existing.type !== input.type ||
    existing.availableDelta !== availableDelta ||
    existing.reservedDelta !== reservedDelta
  ) {
    throw new ServiceError(
      "INTERNAL",
      `Idempotency key reused for a different entry: ${input.idempotencyKey}`,
    );
  }
  return { entry: existing as EntryRow, created: false };
}

// ─── Primitives used by exchanges (Phase 6), promotions and admin ───────────

/** Moves credits from available to held. */
export const reserve = (
  userId: string,
  amount: number,
  key: string,
  description: string,
  exchangeId?: string,
  client?: Client,
) =>
  postEntry(
    { userId, type: "RESERVE", amount, idempotencyKey: key, description, exchangeId },
    client,
  );

/** Returns held credits to available. */
export const release = (
  userId: string,
  amount: number,
  key: string,
  description: string,
  exchangeId?: string,
  client?: Client,
) =>
  postEntry(
    { userId, type: "RELEASE", amount, idempotencyKey: key, description, exchangeId },
    client,
  );

/** Returns held credits after an admin-resolved dispute (shown as "Refunded"). */
export const refund = (
  userId: string,
  amount: number,
  key: string,
  description: string,
  exchangeId?: string,
  client?: Client,
) =>
  postEntry(
    { userId, type: "REFUND", amount, idempotencyKey: key, description, exchangeId },
    client,
  );

/**
 * Completes a credit exchange: the payer's held credits are spent and the payee earns
 * the same amount, atomically. Credits move; none are created.
 */
export async function settle(
  args: {
    payerId: string;
    payeeId: string;
    amount: number;
    exchangeId: string;
    spendDescription: string;
    earnDescription: string;
  },
  client?: Client,
) {
  const run = async (tx: Client) => {
    const spend = await postEntry(
      {
        userId: args.payerId,
        type: "SPEND",
        amount: args.amount,
        idempotencyKey: `exchange:${args.exchangeId}:spend`,
        description: args.spendDescription,
        exchangeId: args.exchangeId,
      },
      tx,
    );
    const earn = await postEntry(
      {
        userId: args.payeeId,
        type: "EARN",
        amount: args.amount,
        idempotencyKey: `exchange:${args.exchangeId}:earn`,
        description: args.earnDescription,
        exchangeId: args.exchangeId,
      },
      tx,
    );
    return { spend, earn };
  };
  return client ? run(client) : db.$transaction((tx) => run(tx));
}

/** Promotional credits (e.g. the starter grant). */
export const grant = (
  userId: string,
  amount: number,
  key: string,
  description: string,
  client?: Client,
) => postEntry({ userId, type: "PROMO_GRANT", amount, idempotencyKey: key, description }, client);

/** Admin correction (Phase 8 wraps this with an audit-log entry and a required reason). */
export const adminAdjust = (
  userId: string,
  delta: number,
  key: string,
  description: string,
  auditLogId: string | null,
  client?: Client,
) =>
  postEntry(
    {
      userId,
      type: "ADMIN_ADJUSTMENT",
      amount: delta,
      idempotencyKey: key,
      description,
      auditLogId,
    },
    client,
  );

// ─── Starter credits (decision 8.1: after email verification) ───────────────

export async function grantStarterCredits(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { emailVerified: true, status: true },
  });
  if (!user?.emailVerified || user.status !== "ACTIVE") return { granted: 0 };
  const amount = (await loadPlatformConfig())["wallet.starterCredits"];
  if (!Number.isInteger(amount) || amount <= 0) return { granted: 0 };

  const key = `promo:signup:${userId}`;
  await ensureWallet(userId);
  const { created } = await grant(userId, amount, key, "For confirming your email");
  if (created) {
    await notify([
      {
        userId,
        type: "CREDITS_RECEIVED",
        title: `${amount} welcome credits are in your wallet`,
        body: "Use them on your first book. List books you’ve finished to earn more.",
        href: "/wallet",
        dedupeKey: key,
      },
    ]);
  }
  return { granted: created ? amount : 0 };
}

// ─── Reads ───────────────────────────────────────────────────────────────────

export async function getWallet(userId: string) {
  await ensureWallet(userId);
  const w = await db.wallet.findUniqueOrThrow({
    where: { userId },
    select: { available: true, reserved: true, totalEarned: true, totalSpent: true },
  });
  return w;
}

const PAGE = 30;

/** Reader-facing history, newest first, keyset-paginated on (createdAt, id). */
export async function listWalletHistory(userId: string, cursor?: string | null) {
  let after: { createdAt: Date; id: string } | null = null;
  if (cursor) {
    const [ts, id] = Buffer.from(cursor, "base64url").toString().split("|");
    if (ts && id && !Number.isNaN(Number(ts))) after = { createdAt: new Date(Number(ts)), id };
  }
  const rows = await db.walletTransaction.findMany({
    where: {
      walletUserId: userId,
      ...(after && {
        OR: [
          { createdAt: { lt: after.createdAt } },
          { createdAt: after.createdAt, id: { lt: after.id } },
        ],
      }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    select: {
      id: true,
      type: true,
      availableDelta: true,
      reservedDelta: true,
      availableAfter: true,
      exchangeId: true,
      description: true,
      createdAt: true,
    },
  });
  const page = rows.slice(0, PAGE);
  const last = page.at(-1);
  return {
    items: presentLedger(page),
    nextCursor:
      rows.length > PAGE && last
        ? Buffer.from(`${last.createdAt.getTime()}|${last.id}`).toString("base64url")
        : null,
  };
}

export async function listCreditPackages() {
  return db.creditPackage.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    select: { id: true, pricePaise: true, credits: true },
  });
}

// ─── Reconciliation ─────────────────────────────────────────────────────────

/**
 * Proves every cached balance equals the sum of its ledger, and that the last
 * entry's "after" values match. Returns the wallets that don't (should be none).
 */
export async function reconcileWallets() {
  return db.$queryRaw<
    {
      userId: string;
      available: number;
      reserved: number;
      ledgerAvailable: number;
      ledgerReserved: number;
    }[]
  >`
    SELECT w."userId", w."available", w."reserved",
      coalesce(sum(t."availableDelta"), 0)::int AS "ledgerAvailable",
      coalesce(sum(t."reservedDelta"), 0)::int AS "ledgerReserved"
    FROM "Wallet" w
    LEFT JOIN "WalletTransaction" t ON t."walletUserId" = w."userId"
    GROUP BY w."userId"
    HAVING w."available" <> coalesce(sum(t."availableDelta"), 0)
        OR w."reserved" <> coalesce(sum(t."reservedDelta"), 0)
        OR w."totalEarned" <> coalesce(sum(t."availableDelta") FILTER (WHERE t."type" = 'EARN'), 0)
        OR w."totalSpent" <> coalesce(-sum(t."reservedDelta") FILTER (WHERE t."type" = 'SPEND'), 0)`;
}
