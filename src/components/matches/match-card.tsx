"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { proposeSwapAction } from "@/server/actions/exchanges";
import Link from "next/link";
import type { Route } from "next";
import { ArrowLeftRight, X } from "lucide-react";
import { BookCover } from "@/components/book/book-cover";
import { CreditChip } from "@/components/book/credit-chip";
import { Button } from "@/components/ui/button";
import { dismissMatchAction } from "@/server/actions/discovery";
import type { DirectMatchView } from "@/server/services/matching";
import { possessive } from "@/lib/format";

function Side({ label, book }: { label: string; book: DirectMatchView["mine"] }) {
  return (
    <Link href={`/books/${book.id}` as Route} className="group block min-w-0 text-center">
      <p className="mb-3 type-kicker">{label}</p>
      <BookCover
        title={book.title}
        author={book.author}
        seed={book.id}
        imageUrl={book.coverUrl}
        blurDataUrl={book.blurDataUrl}
        className="mx-auto w-24 transition-transform group-hover:-translate-y-0.5 sm:w-28"
      />
      <p className="mt-3 line-clamp-2 type-book">{book.title}</p>
      <p className="truncate text-sm text-ink-2">{book.author}</p>
      <CreditChip value={book.creditValue} size="sm" className="mt-1.5" />
    </Link>
  );
}

export function MatchCard({ match: m }: { match: DirectMatchView }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const diff = m.valueDifference;
  return (
    <article className="relative rounded-card border border-line bg-card p-5 sm:p-7">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Not interested"
        className="absolute top-2 right-2"
        disabled={pending}
        onClick={() => startTransition(async () => void (await dismissMatchAction(m.id)))}
      >
        <X />
      </Button>
      <p className="pr-10 font-serif text-xl">Looks like you’ve found a match!</p>
      <p className="mt-1 text-sm text-ink-2">
        A reader in {m.theirs.area}, {m.theirs.city} wants your book, and has one you want.
      </p>
      <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-start gap-3">
        <Side label="You give" book={m.mine} />
        <ArrowLeftRight className="mt-24 size-5 text-ink-2" aria-label="in exchange for" />
        <Side label={`From ${possessive(m.other.firstName)} shelf`} book={m.theirs} />
      </div>
      <p className="mt-6 border-t border-line pt-4 text-sm text-ink-2">
        {diff === 0
          ? "Both books carry the same value."
          : `Their book is valued ${Math.abs(diff)} credits ${diff > 0 ? "higher" : "lower"} than yours. A direct swap needs no credits either way.`}
      </p>
      <Button
        className="mt-5 w-full sm:w-auto"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await proposeSwapAction({
              myListingId: m.mine.id,
              theirListingId: m.theirs.id,
            });
            if (!r.ok) return void toast.error(r.error.message);
            toast.success(`Swap proposed. We’ve let ${m.other.firstName} know.`);
            router.push(`/exchanges/${r.data.id}` as Route);
          })
        }
      >
        <ArrowLeftRight /> Propose this swap
      </Button>
    </article>
  );
}
