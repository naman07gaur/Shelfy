import Link from "next/link";
import type { Route } from "next";
import { BookCover } from "@/components/book/book-cover";
import { CreditChip } from "@/components/book/credit-chip";
import type { ExchangeBook } from "@/server/services/exchange-queries";

export function MiniBook({
  book,
  label,
  showValue = true,
  link = true,
}: {
  book: ExchangeBook;
  label: string;
  showValue?: boolean;
  /** Off when the whole card is already a link (links can't nest). */
  link?: boolean;
}) {
  const body = (
    <>
      <BookCover
        title={book.title}
        author={book.author}
        seed={book.id}
        imageUrl={book.coverUrl}
        blurDataUrl={book.blurDataUrl}
        sizes="64px"
        className="w-16 shrink-0"
      />
      <span className="min-w-0">
        <span className="block type-kicker">{label}</span>
        <span className="mt-1 line-clamp-2 type-book group-hover:underline">{book.title}</span>
        <span className="block truncate text-sm text-ink-2">{book.author}</span>
        {showValue && <CreditChip value={book.creditValue} size="sm" className="mt-1" />}
      </span>
    </>
  );
  const className = "group flex min-w-0 items-center gap-4";
  return link ? (
    <Link href={`/books/${book.id}` as Route} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}
