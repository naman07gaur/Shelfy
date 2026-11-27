"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { MiniShelf } from "@/components/illustration/mini-shelf";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main
      id="main"
      className="flex min-h-[70dvh] flex-col items-center justify-center px-4 text-center"
    >
      <MiniShelf className="mb-8" />
      <h1 className="max-w-[16em] type-h2 text-balance">Something slipped between the pages.</h1>
      <p className="mt-3 max-w-[28em] text-ink-2">
        We couldn’t load this just now. Please try again. If it keeps happening, let us know.
      </p>
      {error.digest && <p className="tabular mt-2 text-xs text-ink-3">Reference: {error.digest}</p>}
      <Button onClick={reset} className="mt-8">
        Try again
      </Button>
    </main>
  );
}
