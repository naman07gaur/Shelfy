import Link from "next/link";
import type { Route } from "next";
import { ArrowRight } from "lucide-react";
import { BookCard, type BookCardData } from "@/components/book/book-card";
import { Kicker } from "@/components/layout/section-heading";

/** A titled row of books: swipeable on phones, a grid on larger screens. */
export function Rail({
  id,
  kicker,
  title,
  books,
  seeAll,
}: {
  id: string;
  kicker: string;
  title: string;
  books: BookCardData[];
  seeAll?: Route;
}) {
  if (!books.length) return null;
  return (
    <section aria-labelledby={`${id}-title`} className="py-10">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <Kicker>{kicker}</Kicker>
          <h2 id={`${id}-title`} className="mt-3 type-h2">
            {title}
          </h2>
        </div>
        {seeAll && (
          <Link
            href={seeAll}
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-sage underline-offset-4 hover:underline"
          >
            See all <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:scroll-px-0 md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 lg:grid-cols-4">
        {books.slice(0, 8).map((b) => (
          <li key={b.id} className="w-[44%] shrink-0 snap-start md:w-auto">
            <BookCard book={b} href={`/books/${b.id}` as Route} />
          </li>
        ))}
      </ul>
    </section>
  );
}
