import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { EmptyState } from "@/components/empty-state";
import { DiscoverControls } from "@/components/discover/discover-controls";
import { Rail } from "@/components/discover/rail";
import { ResultsGrid } from "@/components/discover/results-grid";
import { WishFromSearch } from "@/components/discover/wish-button";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getActor } from "@/server/auth/session";
import { listCategories } from "@/server/services/categories";
import { listCities } from "@/server/services/locations";
import {
  getPersonalRails,
  getPublicRails,
  loadViewer,
  searchListings,
  type Viewer,
} from "@/server/services/search";
import { hasActiveFilters, parseSearchParams, type SearchFilters } from "@/lib/validation/search";

export const metadata: Metadata = {
  title: "Discover books",
  description: "Find books from readers near you: search by title, author or category.",
};

async function Results({ filters, viewer }: { filters: SearchFilters; viewer: Viewer }) {
  const { items, nextCursor } = await searchListings(filters, viewer);
  if (!items.length) {
    return (
      <EmptyState
        title={filters.q ? "No one has shelved that one yet." : "No books match those filters."}
        body={
          filters.q
            ? "Add it to your wishlist and we’ll tell you when it arrives."
            : "Try fewer filters, or a wider distance."
        }
        action={
          filters.q ? <WishFromSearch title={filters.q} signedIn={Boolean(viewer)} /> : undefined
        }
      />
    );
  }
  return (
    <section aria-labelledby="results-title">
      <h2 id="results-title" className="sr-only">
        {filters.q ? `Results for “${filters.q}”` : "Books matching your filters"}
      </h2>
      <ResultsGrid
        key={JSON.stringify(filters)}
        filters={filters}
        initial={items}
        initialCursor={nextCursor}
      />
    </section>
  );
}

async function Rails({ viewer }: { viewer: Viewer }) {
  const [pub, personal] = await Promise.all([
    getPublicRails(),
    viewer ? getPersonalRails(viewer) : Promise.resolve({ nearby: [], recommended: [] }),
  ]);
  if (!pub.recent.length) {
    return (
      <EmptyState
        className="mt-10"
        title="The first shelves are being stocked."
        body="Be one of the first readers to list a book. It could be the first thing your neighbours find here."
        action={
          <Button asChild>
            <Link href="/books/new">List a book</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="divide-y divide-line">
      <Rail id="featured" kicker="Featured" title="Picked by Shelfy" books={pub.featured} />
      <Rail
        id="nearby"
        kicker="Close to home"
        title="Near you"
        books={personal.nearby}
        seeAll="/discover?sort=nearest&distance=10"
      />
      <Rail
        id="recommended"
        kicker="Picked for you"
        title="From the genres you love"
        books={personal.recommended}
      />
      <Rail
        id="recent"
        kicker="Fresh on the shelves"
        title="Recently listed"
        books={pub.recent}
        seeAll="/discover?sort=recent"
      />
      <Rail id="popular" kicker="Most wanted" title="Popular with readers" books={pub.popular} />
    </div>
  );
}

async function DiscoverContent({
  searchParams,
}: {
  searchParams: PageProps<"/discover">["searchParams"];
}) {
  const filters = parseSearchParams(await searchParams);
  const actor = await getActor();
  const [viewer, categories, cities] = await Promise.all([
    actor ? loadViewer(actor.userId) : Promise.resolve(null),
    listCategories(),
    listCities(),
  ]);
  const searching = hasActiveFilters(filters) || Boolean(filters.sort);

  return (
    <>
      <DiscoverControls
        filters={filters}
        categories={categories}
        cities={cities}
        hasOrigin={Boolean(viewer?.origin)}
      />
      <div className="mt-10">
        {searching ? (
          <Suspense key={JSON.stringify(filters)} fallback={<GridSkeleton />}>
            <Results filters={filters} viewer={viewer} />
          </Suspense>
        ) : (
          <Rails viewer={viewer} />
        )}
      </div>
    </>
  );
}

function GridSkeleton() {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="space-y-3">
          <Skeleton className="aspect-[4/5]" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export default function DiscoverPage(props: PageProps<"/discover">) {
  return (
    <Container className="py-10 md:py-16">
      <Kicker>Discover</Kicker>
      <h1 className="mt-3 mb-8 type-h1">Find your next read.</h1>
      <Suspense
        fallback={
          <div aria-hidden className="space-y-5">
            <Skeleton className="h-13 w-full rounded-full" />
            <Skeleton className="h-9 w-full" />
            <div className="pt-6">
              <GridSkeleton />
            </div>
          </div>
        }
      >
        <DiscoverContent searchParams={props.searchParams} />
      </Suspense>
    </Container>
  );
}
