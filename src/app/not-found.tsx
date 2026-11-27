import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/brand/wordmark";
import { MiniShelf } from "@/components/illustration/mini-shelf";

export default function NotFound() {
  return (
    <main
      id="main"
      className="flex min-h-dvh flex-col items-center justify-center px-4 text-center"
    >
      <Wordmark className="mb-14" />
      <MiniShelf className="mb-8" />
      <p className="type-kicker">Page not found</p>
      <h1 className="mt-3 max-w-[14em] type-h1 text-balance">
        This page seems to have wandered off the shelf.
      </h1>
      <p className="mt-4 text-ink-2">It may have moved, or it never existed.</p>
      <Button asChild className="mt-8">
        <Link href="/">Back to Shelfy</Link>
      </Button>
    </main>
  );
}
