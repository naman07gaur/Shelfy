"use client";

import { useState, useTransition } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { addWishAction, removeWishForBookAction } from "@/server/actions/discovery";

/** "Add to wishlist" toggle for a canonical book. */
export function WishButton({ bookId, initial }: { bookId: string; initial: boolean }) {
  const [wished, setWished] = useState(initial);
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="quiet"
      aria-pressed={wished}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = wished
            ? await removeWishForBookAction(bookId)
            : await addWishAction({ bookId });
          if (!r.ok) return void toast.error(r.error.message);
          setWished(!wished);
          toast.success(
            wished
              ? "Removed from your wishlist"
              : "On your wishlist. We’ll tell you when more copies appear.",
          );
        })
      }
    >
      {wished ? <BookmarkCheck /> : <Bookmark />}
      {wished ? "On your wishlist" : "Add to wishlist"}
    </Button>
  );
}

/** "Add it to your wishlist" for a search with no results. */
export function WishFromSearch({ title, signedIn }: { title: string; signedIn: boolean }) {
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  if (!signedIn)
    return (
      <Button asChild>
        <a href={`/login?next=${encodeURIComponent(`/wishlist?add=${encodeURIComponent(title)}`)}`}>
          Log in to add it to your wishlist
        </a>
      </Button>
    );
  return (
    <Button
      disabled={pending || done}
      onClick={() =>
        startTransition(async () => {
          const r = await addWishAction({ title, author: "" });
          if (!r.ok) return void toast.error(r.error.message);
          setDone(true);
          toast.success("Added. We’ll tell you when it arrives.");
        })
      }
    >
      <Bookmark /> {done ? `“${title}” is on your wishlist` : `Add “${title}” to my wishlist`}
    </Button>
  );
}
