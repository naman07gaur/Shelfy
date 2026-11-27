-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('EXCHANGE_REQUESTED', 'EXCHANGE_ACCEPTED', 'EXCHANGE_DECLINED', 'NEW_MESSAGE', 'WISHLIST_MATCH', 'DIRECT_MATCH', 'CONFIRMATION_REQUESTED', 'EXCHANGE_COMPLETED', 'CREDITS_RECEIVED', 'CREDITS_RESERVED', 'EXCHANGE_CANCELLED', 'NEW_REVIEW');

-- AlterTable
-- Full-text search over what the owner typed. 'simple' config: no stemming, so author
-- names and Indian-language titles aren't mangled; trigram indexes below add fuzziness.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() isn't IMMUTABLE, so wrap it for use in generated columns and indexes.
CREATE OR REPLACE FUNCTION shelfy_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

ALTER TABLE "BookListing" ADD COLUMN "searchVector" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', shelfy_unaccent(coalesce("title", ''))), 'A') ||
  setweight(to_tsvector('simple', shelfy_unaccent(coalesce("author", ''))), 'A') ||
  setweight(to_tsvector('simple', shelfy_unaccent(coalesce("description", ''))), 'C')
) STORED;

-- CreateTable
CREATE TABLE "WishlistItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "bookId" TEXT,
    "title" TEXT NOT NULL,
    "author" TEXT,
    "titleKey" TEXT NOT NULL,
    "authorKey" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectMatch" (
    "id" TEXT NOT NULL,
    "userAId" TEXT NOT NULL,
    "listingAId" TEXT NOT NULL,
    "userBId" TEXT NOT NULL,
    "listingBId" TEXT NOT NULL,
    "dismissedByA" BOOLEAN NOT NULL DEFAULT false,
    "dismissedByB" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "dedupeKey" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WishlistItem_titleKey_idx" ON "WishlistItem"("titleKey");

-- CreateIndex
CREATE INDEX "WishlistItem_bookId_idx" ON "WishlistItem"("bookId");

-- CreateIndex
CREATE UNIQUE INDEX "WishlistItem_userId_titleKey_authorKey_key" ON "WishlistItem"("userId", "titleKey", "authorKey");

-- CreateIndex
CREATE INDEX "DirectMatch_userAId_idx" ON "DirectMatch"("userAId");

-- CreateIndex
CREATE INDEX "DirectMatch_userBId_idx" ON "DirectMatch"("userBId");

-- CreateIndex
CREATE UNIQUE INDEX "DirectMatch_listingAId_listingBId_key" ON "DirectMatch"("listingAId", "listingBId");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectMatch" ADD CONSTRAINT "DirectMatch_userAId_fkey" FOREIGN KEY ("userAId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectMatch" ADD CONSTRAINT "DirectMatch_listingAId_fkey" FOREIGN KEY ("listingAId") REFERENCES "BookListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectMatch" ADD CONSTRAINT "DirectMatch_userBId_fkey" FOREIGN KEY ("userBId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectMatch" ADD CONSTRAINT "DirectMatch_listingBId_fkey" FOREIGN KEY ("listingBId") REFERENCES "BookListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Hand-written: search indexes and constraints ──────────────────────────
CREATE INDEX "BookListing_searchVector_idx" ON "BookListing" USING GIN ("searchVector");
CREATE INDEX "BookListing_title_trgm_idx" ON "BookListing" USING GIN (lower(shelfy_unaccent("title")) gin_trgm_ops);
CREATE INDEX "BookListing_author_trgm_idx" ON "BookListing" USING GIN (lower(shelfy_unaccent("author")) gin_trgm_ops);
CREATE INDEX "Book_title_trgm_idx" ON "Book" USING GIN (lower(shelfy_unaccent("title")) gin_trgm_ops);
CREATE INDEX "Book_author_trgm_idx" ON "Book" USING GIN (lower(shelfy_unaccent("author")) gin_trgm_ops);

ALTER TABLE "DirectMatch"
  ADD CONSTRAINT "DirectMatch_canonical_order" CHECK ("userAId" < "userBId");
