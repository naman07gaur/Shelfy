-- Replace the generated "searchVector" column with an expression index, so Prisma's
-- schema diff never tries to drop it. Queries must call shelfy_listing_tsv() with the
-- same arguments (src/server/services/search.ts) for the index to be used.
--
-- Safe to re-run (IF EXISTS / IF NOT EXISTS): PostgreSQL doesn't run this file in one
-- transaction, so a failure part-way must be recoverable with `migrate resolve --rolled-back`.
DROP INDEX IF EXISTS "BookListing_searchVector_idx";
ALTER TABLE "BookListing" DROP COLUMN IF EXISTS "searchVector";

-- Function names are schema-qualified: PostgreSQL 17+ builds indexes (and runs ANALYZE /
-- VACUUM) with search_path = pg_catalog, so an unqualified shelfy_unaccent() isn't found.
CREATE OR REPLACE FUNCTION public.shelfy_listing_tsv(title text, author text, description text)
  RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$
    SELECT setweight(to_tsvector('simple', public.shelfy_unaccent(coalesce(title, ''))), 'A') ||
           setweight(to_tsvector('simple', public.shelfy_unaccent(coalesce(author, ''))), 'A') ||
           setweight(to_tsvector('simple', public.shelfy_unaccent(coalesce(description, ''))), 'C')
  $$;

CREATE INDEX IF NOT EXISTS "BookListing_search_idx" ON "BookListing"
  USING GIN (public.shelfy_listing_tsv("title", "author", "description"));
