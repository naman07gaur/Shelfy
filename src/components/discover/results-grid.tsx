"use client";

import { useState, useTransition } from "react";
import type { Route } from "next";
import { BookCard, type BookCardData } from "@/components/book/book-card";
import { Button } from "@/components/ui/button";
import { loadMoreListingsAction } from "@/server/actions/discovery";
import type { SearchFilters } from "@/lib/validation/search";

/** Search results with "Load more" (keeps the reader's place; works without infinite-scroll traps). */
export function ResultsGrid({
  filters,
  initial,
  initialCursor,
}: {
  filters: SearchFilters;
  initial: BookCardData[];
  initialCursor: string | null;
}) {
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
        {items.map((b, i) => (
          <li key={b.id}>
            <BookCard book={b} href={`/books/${b.id}` as Route} priority={i < 4} />
          </li>
        ))}
      </ul>
      {cursor && (
        <div className="mt-12 flex justify-center">
          <Button
            variant="quiet"
            size="lg"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const page = await loadMoreListingsAction(filters, cursor);
                setItems((prev) => [
                  ...prev,
                  ...page.items.filter((p) => !prev.some((x) => x.id === p.id)),
                ]);
                setCursor(page.nextCursor);
              })
            }
          >
            {pending ? "Loading…" : "Show more books"}
          </Button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {items.length} books shown
      </p>
    </>
  );
}
