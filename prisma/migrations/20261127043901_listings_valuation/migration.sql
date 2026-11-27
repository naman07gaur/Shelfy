-- CreateEnum
CREATE TYPE "BookCondition" AS ENUM ('LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE', 'POOR');

-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'EXCHANGED', 'PAUSED', 'REMOVED', 'HIDDEN', 'REJECTED');

-- CreateTable
CREATE TABLE "Book" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "titleKey" TEXT NOT NULL,
    "authorKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Book_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookListing" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "areaId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "mrpPaise" INTEGER NOT NULL,
    "edition" VARCHAR(80),
    "publicationYear" INTEGER,
    "condition" "BookCondition" NOT NULL,
    "creditValue" INTEGER NOT NULL,
    "valuationRuleVersion" INTEGER NOT NULL,
    "valuationSnapshot" JSONB NOT NULL,
    "allowsMeetup" BOOLEAN NOT NULL,
    "allowsShipping" BOOLEAN NOT NULL,
    "status" "ListingStatus" NOT NULL DEFAULT 'AVAILABLE',
    "moderationNote" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookImage" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "listingId" TEXT,
    "position" INTEGER,
    "keyLarge" TEXT NOT NULL,
    "keyMedium" TEXT NOT NULL,
    "keyThumb" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "blurDataUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ValuationRule" (
    "version" INTEGER NOT NULL,
    "baseFactorPct" INTEGER NOT NULL,
    "conditionFactorsPct" JSONB NOT NULL,
    "adjustPercent" INTEGER NOT NULL,
    "roundTo" INTEGER NOT NULL,
    "minValue" INTEGER NOT NULL,
    "mrpMinPaise" INTEGER NOT NULL,
    "mrpMaxPaise" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ValuationRule_pkey" PRIMARY KEY ("version")
);

-- CreateTable
CREATE TABLE "PlatformConfig" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformConfig_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "Book_titleKey_idx" ON "Book"("titleKey");

-- CreateIndex
CREATE UNIQUE INDEX "Book_titleKey_authorKey_key" ON "Book"("titleKey", "authorKey");

-- CreateIndex
CREATE INDEX "BookListing_status_publishedAt_id_idx" ON "BookListing"("status", "publishedAt" DESC, "id");

-- CreateIndex
CREATE INDEX "BookListing_status_categoryId_publishedAt_idx" ON "BookListing"("status", "categoryId", "publishedAt" DESC);

-- CreateIndex
CREATE INDEX "BookListing_status_creditValue_idx" ON "BookListing"("status", "creditValue");

-- CreateIndex
CREATE INDEX "BookListing_ownerId_status_idx" ON "BookListing"("ownerId", "status");

-- CreateIndex
CREATE INDEX "BookListing_areaId_status_idx" ON "BookListing"("areaId", "status");

-- CreateIndex
CREATE INDEX "BookListing_bookId_status_idx" ON "BookListing"("bookId", "status");

-- CreateIndex
CREATE INDEX "BookImage_ownerId_listingId_idx" ON "BookImage"("ownerId", "listingId");

-- CreateIndex
CREATE INDEX "BookImage_listingId_createdAt_idx" ON "BookImage"("listingId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BookImage_listingId_position_key" ON "BookImage"("listingId", "position");

-- AddForeignKey
ALTER TABLE "BookListing" ADD CONSTRAINT "BookListing_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookListing" ADD CONSTRAINT "BookListing_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookListing" ADD CONSTRAINT "BookListing_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "BookCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookListing" ADD CONSTRAINT "BookListing_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookListing" ADD CONSTRAINT "BookListing_valuationRuleVersion_fkey" FOREIGN KEY ("valuationRuleVersion") REFERENCES "ValuationRule"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookImage" ADD CONSTRAINT "BookImage_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookImage" ADD CONSTRAINT "BookImage_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "BookListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Hand-written constraints ───────────────────────────────────────────────
ALTER TABLE "BookListing"
  ADD CONSTRAINT "BookListing_handover_method" CHECK ("allowsMeetup" OR "allowsShipping"),
  ADD CONSTRAINT "BookListing_creditValue_positive" CHECK ("creditValue" > 0),
  ADD CONSTRAINT "BookListing_mrp_positive" CHECK ("mrpPaise" > 0),
  ADD CONSTRAINT "BookListing_year_range" CHECK ("publicationYear" IS NULL OR "publicationYear" BETWEEN 1450 AND 2100);

ALTER TABLE "BookImage"
  ADD CONSTRAINT "BookImage_position_range" CHECK ("position" IS NULL OR "position" BETWEEN 0 AND 31),
  ADD CONSTRAINT "BookImage_attached_has_position" CHECK (("listingId" IS NULL) = ("position" IS NULL));

ALTER TABLE "ValuationRule"
  ADD CONSTRAINT "ValuationRule_sane" CHECK (
    "baseFactorPct" > 0 AND "adjustPercent" BETWEEN 0 AND 50 AND "roundTo" > 0
    AND "minValue" > 0 AND "mrpMinPaise" > 0 AND "mrpMaxPaise" > "mrpMinPaise"
  );

-- At most one active valuation rule.
CREATE UNIQUE INDEX "ValuationRule_single_active" ON "ValuationRule" ("isActive") WHERE "isActive";
