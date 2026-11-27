import Link from "next/link";
import type { Route } from "next";
import { BookCover } from "./book-cover";
import { CreditChip } from "./credit-chip";
import { ConditionScale } from "./condition-scale";
import type { BookCondition } from "@/lib/conditions";
import { formatDistance, possessive } from "@/lib/format";
import { cn } from "@/lib/cn";

/** Public card shape — matches `ListingCard` in docs/API_SPEC.md. Never contains private data. */
export type BookCardData = {
  id: string;
  title: string;
  author: string;
  coverUrl?: string | null;
  blurDataUrl?: string | null;
  creditValue: number;
  condition: BookCondition;
  area: string;
  city: string;
  distanceKm?: number | null;
  ownerFirstName: string;
  shipsOnly?: boolean;
  /** Owner-only badge, e.g. "Paused". */
  badge?: string | null;
};

type BookCardProps = {
  book: BookCardData;
  /** Omit to render a non-interactive card (e.g. sample shelf before listings exist). */
  href?: Route;
  priority?: boolean;
  className?: string;
};

export function BookCard({ book, href, priority, className }: BookCardProps) {
  const distance = formatDistance(book.distanceKm);
  const place = book.shipsOnly
    ? `${book.city} · Ships`
    : distance
      ? book.area
      : `${book.area}, ${book.city}`;

  const body = (
    <>
      <div className="relative flex aspect-[4/5] items-end justify-center overflow-hidden rounded-card bg-paper-2 px-[11%] pt-[11%] transition-colors duration-200 group-hover:bg-paper-3">
        {book.badge && (
          <span className="absolute top-2.5 left-2.5 z-10 rounded-full bg-ink px-2.5 py-1 text-xs font-medium text-paper">
            {book.badge}
          </span>
        )}
        <BookCover
          title={book.title}
          author={book.author}
          seed={book.id}
          imageUrl={book.coverUrl}
          blurDataUrl={book.blurDataUrl}
          priority={priority}
          className="w-[86%] origin-bottom-left transition-transform duration-300 ease-page motion-safe:group-hover:-translate-y-[3px] motion-safe:group-hover:-rotate-[1.5deg]"
        />
      </div>

      <div className="pt-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="line-clamp-2 type-book">{book.title}</h3>
            <p className="mt-0.5 truncate text-sm text-ink-2">{book.author}</p>
          </div>
          <CreditChip value={book.creditValue} className="mt-0.5" />
        </div>
        <ConditionScale condition={book.condition} className="mt-2" />
        <p className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 border-t border-line pt-2.5 text-[0.8125rem] text-ink-2">
          <span>
            From{" "}
            <em className="font-serif text-sm text-ink not-italic">
              {possessive(book.ownerFirstName)}
            </em>{" "}
            shelf
          </span>
          <Dot />
          <span>{place}</span>
          {distance && !book.shipsOnly && (
            <>
              <Dot />
              <span>{distance}</span>
            </>
          )}
        </p>
      </div>
    </>
  );

  return href ? (
    // `relative` keeps the visually-hidden labels inside the card (and inside scrolling rails).
    <Link href={href} className={cn("group relative block rounded-card", className)}>
      {body}
    </Link>
  ) : (
    <article className={cn("group relative", className)}>{body}</article>
  );
}

function Dot() {
  return <span aria-hidden className="size-[3px] rounded-full bg-ink-3" />;
}
