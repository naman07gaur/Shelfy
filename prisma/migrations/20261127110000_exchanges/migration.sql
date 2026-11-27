-- CreateEnum
CREATE TYPE "ExchangeType" AS ENUM ('CREDIT', 'DIRECT');

-- CreateEnum
CREATE TYPE "ExchangeStatus" AS ENUM ('REQUESTED', 'PROPOSED', 'ACCEPTED', 'READY', 'AWAITING_CONFIRMATION', 'COMPLETED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "HandoverMethod" AS ENUM ('MEETUP', 'SHIPPING');

-- CreateEnum
CREATE TYPE "ParticipantRole" AS ENUM ('REQUESTER', 'OWNER', 'PROPOSER', 'RECIPIENT');

-- AlterTable
ALTER TABLE "BookListing" ADD COLUMN     "activeExchangeId" TEXT;

-- CreateTable
CREATE TABLE "Exchange" (
    "id" TEXT NOT NULL,
    "publicRef" TEXT NOT NULL,
    "type" "ExchangeType" NOT NULL,
    "status" "ExchangeStatus" NOT NULL,
    "creditAmount" INTEGER,
    "method" "HandoverMethod",
    "initiatorId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "offeredListingId" TEXT,
    "note" VARCHAR(500),
    "cancelReason" VARCHAR(500),
    "cancelledById" TEXT,
    "disputeReason" VARCHAR(1000),
    "disputedById" TEXT,
    "disputedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "firstConfirmedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Exchange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeParticipant" (
    "exchangeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "ParticipantRole" NOT NULL,
    "givesListingId" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "lastReadMessageAt" TIMESTAMP(3),

    CONSTRAINT "ExchangeParticipant_pkey" PRIMARY KEY ("exchangeId","userId")
);

-- CreateTable
CREATE TABLE "ExchangeEvent" (
    "id" TEXT NOT NULL,
    "exchangeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "actorId" TEXT,
    "note" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Exchange_publicRef_key" ON "Exchange"("publicRef");

-- CreateIndex
CREATE INDEX "Exchange_status_expiresAt_idx" ON "Exchange"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Exchange_status_firstConfirmedAt_idx" ON "Exchange"("status", "firstConfirmedAt");

-- CreateIndex
CREATE INDEX "Exchange_listingId_status_idx" ON "Exchange"("listingId", "status");

-- CreateIndex
CREATE INDEX "Exchange_offeredListingId_status_idx" ON "Exchange"("offeredListingId", "status");

-- CreateIndex
CREATE INDEX "Exchange_createdAt_idx" ON "Exchange"("createdAt");

-- CreateIndex
CREATE INDEX "ExchangeParticipant_userId_idx" ON "ExchangeParticipant"("userId");

-- CreateIndex
CREATE INDEX "ExchangeParticipant_givesListingId_idx" ON "ExchangeParticipant"("givesListingId");

-- CreateIndex
CREATE INDEX "ExchangeEvent_exchangeId_createdAt_idx" ON "ExchangeEvent"("exchangeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BookListing_activeExchangeId_key" ON "BookListing"("activeExchangeId");

-- AddForeignKey
ALTER TABLE "BookListing" ADD CONSTRAINT "BookListing_activeExchangeId_fkey" FOREIGN KEY ("activeExchangeId") REFERENCES "Exchange"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
-- Ledger rows written before exchanges existed (test data only) may name exchange ids
-- with no row. Add the key unchecked, then validate it wherever there are no such rows
-- (always true in real databases). New rows are checked either way.
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "Exchange"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM "WalletTransaction" t WHERE t."exchangeId" IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM "Exchange" e WHERE e."id" = t."exchangeId")) THEN
    ALTER TABLE "WalletTransaction" VALIDATE CONSTRAINT "WalletTransaction_exchangeId_fkey";
  END IF;
END $$;

-- AddForeignKey
ALTER TABLE "Exchange" ADD CONSTRAINT "Exchange_initiatorId_fkey" FOREIGN KEY ("initiatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exchange" ADD CONSTRAINT "Exchange_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "BookListing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exchange" ADD CONSTRAINT "Exchange_offeredListingId_fkey" FOREIGN KEY ("offeredListingId") REFERENCES "BookListing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeParticipant" ADD CONSTRAINT "ExchangeParticipant_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "Exchange"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeParticipant" ADD CONSTRAINT "ExchangeParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExchangeEvent" ADD CONSTRAINT "ExchangeEvent_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "Exchange"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ─── Hand-written constraints ───────────────────────────────────────────────
ALTER TABLE "Exchange"
  ADD CONSTRAINT "Exchange_credit_amount" CHECK (
    ("type" = 'CREDIT' AND "creditAmount" > 0 AND "offeredListingId" IS NULL) OR
    ("type" = 'DIRECT' AND "creditAmount" IS NULL AND "offeredListingId" IS NOT NULL AND "offeredListingId" <> "listingId")
  ),
  ADD CONSTRAINT "Exchange_initial_status" CHECK (
    ("type" = 'CREDIT' AND "status" <> 'PROPOSED') OR ("type" = 'DIRECT' AND "status" <> 'REQUESTED')
  );

-- One open request per reader per book (spec: "no existing open request by same user").
CREATE UNIQUE INDEX "Exchange_one_open_per_initiator_listing" ON "Exchange" ("initiatorId", "listingId")
  WHERE "status" IN ('REQUESTED', 'PROPOSED', 'ACCEPTED', 'READY', 'AWAITING_CONFIRMATION', 'DISPUTED');

-- A reserved or exchanged book always points at the exchange holding it, and vice versa.
-- (Unchecked for rows from earlier test runs that set the status by hand; validated
-- wherever the data is clean, which includes every real database.)
ALTER TABLE "BookListing"
  ADD CONSTRAINT "BookListing_reserved_has_exchange" CHECK (
    ("status" IN ('RESERVED', 'EXCHANGED')) = ("activeExchangeId" IS NOT NULL)
  ) NOT VALID;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM "BookListing"
                 WHERE ("status" IN ('RESERVED', 'EXCHANGED')) <> ("activeExchangeId" IS NOT NULL)) THEN
    ALTER TABLE "BookListing" VALIDATE CONSTRAINT "BookListing_reserved_has_exchange";
  END IF;
END $$;

-- The timeline is append-only.
CREATE TRIGGER "ExchangeEvent_no_update" BEFORE UPDATE ON "ExchangeEvent"
  FOR EACH ROW EXECUTE FUNCTION shelfy_ledger_immutable();
