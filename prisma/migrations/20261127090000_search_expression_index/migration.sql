-- Replace the generated "searchVector" column with an expression index, so Prisma's
-- schema diff never tries to drop it. Queries must call shelfy_listing_tsv() with the
-- same arguments (src/server/services/search.ts) for the index to be used.
DROP INDEX "BookListing_searchVector_idx";
ALTER TABLE "BookListing" DROP COLUMN "searchVector";

CREATE OR REPLACE FUNCTION shelfy_listing_tsv(title text, author text, description text)
  RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$
    SELECT setweight(to_tsvector('simple', shelfy_unaccent(coalesce(title, ''))), 'A') ||
           setweight(to_tsvector('simple', shelfy_unaccent(coalesce(author, ''))), 'A') ||
           setweight(to_tsvector('simple', shelfy_unaccent(coalesce(description, ''))), 'C')
  $$;

CREATE INDEX "BookListing_search_idx" ON "BookListing"
  USING GIN (shelfy_listing_tsv("title", "author", "description"));
