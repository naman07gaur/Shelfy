-- CreateEnum
CREATE TYPE "WalletTxType" AS ENUM ('RESERVE', 'RELEASE', 'SPEND', 'EARN', 'PURCHASE', 'REFUND', 'ADMIN_ADJUSTMENT', 'PROMO_GRANT');

-- CreateTable
CREATE TABLE "Wallet" (
    "userId" TEXT NOT NULL,
    "available" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "totalEarned" INTEGER NOT NULL DEFAULT 0,
    "totalSpent" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "WalletTransaction" (
    "id" TEXT NOT NULL,
    "walletUserId" TEXT NOT NULL,
    "type" "WalletTxType" NOT NULL,
    "availableDelta" INTEGER NOT NULL,
    "reservedDelta" INTEGER NOT NULL,
    "availableAfter" INTEGER NOT NULL,
    "reservedAfter" INTEGER NOT NULL,
    "exchangeId" TEXT,
    "auditLogId" TEXT,
    "externalRef" TEXT,
    "description" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditPackage" (
    "id" TEXT NOT NULL,
    "pricePaise" INTEGER NOT NULL,
    "credits" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "CreditPackage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletTransaction_idempotencyKey_key" ON "WalletTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WalletTransaction_walletUserId_createdAt_id_idx" ON "WalletTransaction"("walletUserId", "createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "WalletTransaction_exchangeId_idx" ON "WalletTransaction"("exchangeId");

-- AddForeignKey
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_walletUserId_fkey" FOREIGN KEY ("walletUserId") REFERENCES "Wallet"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ════════════════════════════════════════════════════════════════════════════
-- Hand-written: the ledger is the source of truth and the database enforces it.
-- ════════════════════════════════════════════════════════════════════════════

-- Balances can never go negative.
ALTER TABLE "Wallet"
  ADD CONSTRAINT "Wallet_nonnegative" CHECK ("available" >= 0 AND "reserved" >= 0 AND "totalEarned" >= 0 AND "totalSpent" >= 0);

ALTER TABLE "WalletTransaction"
  ADD CONSTRAINT "WalletTransaction_available_after_nonnegative" CHECK ("availableAfter" >= 0),
  ADD CONSTRAINT "WalletTransaction_reserved_after_nonnegative" CHECK ("reservedAfter" >= 0),
  -- Each type has exactly one allowed delta shape (docs/DATABASE_SCHEMA.md).
  ADD CONSTRAINT "WalletTransaction_delta_shape" CHECK (
    CASE "type"
      WHEN 'RESERVE'          THEN "reservedDelta" > 0 AND "availableDelta" = -"reservedDelta"
      WHEN 'RELEASE'          THEN "availableDelta" > 0 AND "reservedDelta" = -"availableDelta"
      WHEN 'REFUND'           THEN "availableDelta" > 0 AND "reservedDelta" = -"availableDelta"
      WHEN 'SPEND'            THEN "availableDelta" = 0 AND "reservedDelta" < 0
      WHEN 'EARN'             THEN "availableDelta" > 0 AND "reservedDelta" = 0
      WHEN 'PURCHASE'         THEN "availableDelta" > 0 AND "reservedDelta" = 0
      WHEN 'PROMO_GRANT'      THEN "availableDelta" > 0 AND "reservedDelta" = 0
      WHEN 'ADMIN_ADJUSTMENT' THEN "availableDelta" <> 0 AND "reservedDelta" = 0
    END
  ),
  -- Real purchases only ever carry a payment-provider reference.
  ADD CONSTRAINT "WalletTransaction_purchase_has_ref" CHECK ("type" <> 'PURCHASE' OR "externalRef" IS NOT NULL);

-- 1) BEFORE INSERT: lock the wallet row and compute the balances after this entry.
--    Concurrent entries for the same wallet queue on the row lock, so two
--    reservations can never both spend the same credits. If the result would be
--    negative, the CHECKs above reject the insert.
--    With INSERT … ON CONFLICT DO NOTHING a duplicate idempotency key inserts
--    nothing and the AFTER trigger below never runs, so retries are no-ops.
CREATE FUNCTION shelfy_ledger_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  w "Wallet"%ROWTYPE;
BEGIN
  SELECT * INTO w FROM "Wallet" WHERE "userId" = NEW."walletUserId" FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No wallet for user %', NEW."walletUserId" USING ERRCODE = 'foreign_key_violation';
  END IF;
  NEW."availableAfter" := w."available" + NEW."availableDelta";
  NEW."reservedAfter"  := w."reserved"  + NEW."reservedDelta";
  RETURN NEW;
END $$;

-- 2) AFTER INSERT: apply the entry to the cached balances (only runs if the row was written).
CREATE FUNCTION shelfy_ledger_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('shelfy.ledger_write', 'on', true);
  UPDATE "Wallet" SET
    "available"   = NEW."availableAfter",
    "reserved"    = NEW."reservedAfter",
    "totalEarned" = "totalEarned" + CASE WHEN NEW."type" = 'EARN' THEN NEW."availableDelta" ELSE 0 END,
    "totalSpent"  = "totalSpent"  + CASE WHEN NEW."type" = 'SPEND' THEN -NEW."reservedDelta" ELSE 0 END,
    "updatedAt"   = now()
  WHERE "userId" = NEW."walletUserId";
  PERFORM set_config('shelfy.ledger_write', 'off', true);
  RETURN NULL;
END $$;

CREATE TRIGGER "WalletTransaction_before_insert" BEFORE INSERT ON "WalletTransaction"
  FOR EACH ROW EXECUTE FUNCTION shelfy_ledger_before_insert();
CREATE TRIGGER "WalletTransaction_after_insert" AFTER INSERT ON "WalletTransaction"
  FOR EACH ROW EXECUTE FUNCTION shelfy_ledger_after_insert();

-- 3) The ledger is append-only.
CREATE FUNCTION shelfy_ledger_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'WalletTransaction is append-only' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER "WalletTransaction_no_update" BEFORE UPDATE OR DELETE ON "WalletTransaction"
  FOR EACH ROW EXECUTE FUNCTION shelfy_ledger_immutable();
CREATE TRIGGER "WalletTransaction_no_truncate" BEFORE TRUNCATE ON "WalletTransaction"
  FOR EACH STATEMENT EXECUTE FUNCTION shelfy_ledger_immutable();

-- 4) Balances change only through the ledger: no credits without a ledger row.
CREATE FUNCTION shelfy_wallet_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."available" <> 0 OR NEW."reserved" <> 0 OR NEW."totalEarned" <> 0 OR NEW."totalSpent" <> 0 THEN
      RAISE EXCEPTION 'Wallets start empty; credits arrive only via WalletTransaction' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Wallets cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF current_setting('shelfy.ledger_write', true) IS DISTINCT FROM 'on' AND (
       NEW."available" IS DISTINCT FROM OLD."available" OR NEW."reserved" IS DISTINCT FROM OLD."reserved"
    OR NEW."totalEarned" IS DISTINCT FROM OLD."totalEarned" OR NEW."totalSpent" IS DISTINCT FROM OLD."totalSpent") THEN
    RAISE EXCEPTION 'Wallet balances change only through WalletTransaction' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Wallet_guard" BEFORE INSERT OR UPDATE OR DELETE ON "Wallet"
  FOR EACH ROW EXECUTE FUNCTION shelfy_wallet_guard();

-- Every existing reader gets an (empty) wallet. Starter credits are granted by the
-- app (idempotent key promo:signup:<userId>), never by a migration.
INSERT INTO "Wallet" ("userId") SELECT "id" FROM "User" ON CONFLICT DO NOTHING;
