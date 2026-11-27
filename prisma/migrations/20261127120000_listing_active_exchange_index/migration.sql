-- DropIndex
DROP INDEX "BookListing_activeExchangeId_key";

-- CreateIndex
CREATE INDEX "BookListing_activeExchangeId_idx" ON "BookListing"("activeExchangeId");

