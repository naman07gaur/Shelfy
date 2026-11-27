"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Route } from "next";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { BookSuggest } from "@/components/discover/book-suggest";
import { CreditChip } from "@/components/book/credit-chip";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, fieldBase } from "@/components/ui/input";
import { addWishAction, removeWishAction } from "@/server/actions/discovery";
import type { WishlistEntry } from "@/server/services/wishlist";
import { cn } from "@/lib/cn";

export function WishlistView({
  items,
  initialTitle,
}: {
  items: WishlistEntry[];
  initialTitle?: string;
}) {
  const [title, setTitle] = useState(initialTitle ?? "");
  const [author, setAuthor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const add = (input: { bookId: string } | { title: string; author: string }) =>
    startTransition(async () => {
      setError(null);
      const r = await addWishAction(input);
      if (!r.ok) return setError(r.error.fieldErrors?.title ?? r.error.message);
      setTitle("");
      setAuthor("");
      toast.success(
        r.data.created ? "Added to your wishlist" : "That one’s already on your wishlist",
      );
    });

  return (
    <div className="space-y-12">
      <form
        className="rounded-card border border-line bg-card p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          add({ title, author });
        }}
      >
        <h2 className="type-h3">I want this book</h2>
        <p className="mt-1 text-sm text-ink-2">
          Even if nobody has listed it yet. We’ll tell you when a copy appears.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
          <div className="space-y-2">
            <label htmlFor="wish-title" className="text-sm font-medium">
              Title
            </label>
            <BookSuggest
              id="wish-title"
              value={title}
              onChange={setTitle}
              onPick={(s) => add({ bookId: s.id })}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "wish-error" : undefined}
              inputClassName={cn(fieldBase, "h-12")}
            />
          </div>
          <Field id="wish-author" label="Author" optional>
            {(a) => <Input {...a} value={author} onChange={(e) => setAuthor(e.target.value)} />}
          </Field>
          <Button type="submit" className="h-12" disabled={pending || !title.trim()}>
            Add
          </Button>
        </div>
        {error && (
          <p id="wish-error" role="alert" className="mt-3 text-[0.8125rem] text-brick">
            {error}
          </p>
        )}
      </form>

      {items.length === 0 ? (
        <EmptyState
          title="Your next favourite read is waiting to be discovered."
          body="Add books you’re hoping to read. When someone lists one, it shows up here and we let you know."
        />
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {items.map((w) => (
            <WishRow key={w.id} item={w} />
          ))}
        </ul>
      )}
    </div>
  );
}

function WishRow({ item: w }: { item: WishlistEntry }) {
  const [pending, startTransition] = useTransition();
  return (
    <li className="flex items-center gap-4 py-4">
      <div className="relative h-18 w-12 shrink-0 overflow-hidden rounded-[3px] bg-paper-2">
        {w.cheapest?.coverUrl && (
          <Image
            src={w.cheapest.coverUrl}
            alt=""
            fill
            unoptimized
            className="object-cover"
            sizes="48px"
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-serif text-lg">{w.title}</p>
        {w.author && <p className="truncate text-sm text-ink-2">{w.author}</p>}
        <p className="mt-1 text-sm">
          {w.cheapest ? (
            <Link
              href={`/books/${w.cheapest.listingId}` as Route}
              className="inline-flex items-center gap-2 font-medium text-sage underline-offset-4 hover:underline"
            >
              {w.availableCount === 1 ? "1 copy available" : `${w.availableCount} copies available`}
              <span className="text-ink-2">from</span>{" "}
              <CreditChip value={w.cheapest.creditValue} size="sm" />
            </Link>
          ) : (
            <span className="text-ink-2">Not on any shelf yet. We’ll tell you when it is.</span>
          )}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${w.title} from your wishlist`}
        disabled={pending}
        onClick={() => startTransition(async () => void (await removeWishAction(w.id)))}
      >
        <Trash2 />
      </Button>
    </li>
  );
}
