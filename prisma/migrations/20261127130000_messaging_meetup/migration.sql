-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('USER', 'SYSTEM');

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "exchangeId" TEXT NOT NULL,
    "senderId" TEXT,
    "kind" "MessageKind" NOT NULL DEFAULT 'USER',
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetupPlan" (
    "exchangeId" TEXT NOT NULL,
    "method" "HandoverMethod" NOT NULL,
    "publicPlace" VARCHAR(200),
    "proposedTime" TIMESTAMP(3),
    "shippingNote" VARCHAR(500),
    "proposedById" TEXT NOT NULL,
    "agreedById" TEXT,
    "agreedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetupPlan_pkey" PRIMARY KEY ("exchangeId")
);

-- CreateIndex
CREATE INDEX "Message_exchangeId_createdAt_id_idx" ON "Message"("exchangeId", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "Exchange"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetupPlan" ADD CONSTRAINT "MeetupPlan_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "Exchange"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ─── Hand-written constraints ───────────────────────────────────────────────
ALTER TABLE "Message"
  ADD CONSTRAINT "Message_sender_matches_kind" CHECK (("kind" = 'SYSTEM') = ("senderId" IS NULL)),
  ADD CONSTRAINT "Message_body_not_blank" CHECK (length(btrim("body")) > 0);

-- Chat history is a record of what was said: it can't be edited.
CREATE TRIGGER "Message_no_update" BEFORE UPDATE ON "Message"
  FOR EACH ROW EXECUTE FUNCTION shelfy_ledger_immutable();

ALTER TABLE "MeetupPlan"
  ADD CONSTRAINT "MeetupPlan_method_fields" CHECK (
    ("method" = 'MEETUP' AND "publicPlace" IS NOT NULL) OR ("method" = 'SHIPPING' AND "shippingNote" IS NOT NULL)
  ),
  ADD CONSTRAINT "MeetupPlan_not_self_agreed" CHECK ("agreedById" IS NULL OR "agreedById" <> "proposedById");
