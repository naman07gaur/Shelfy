import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { EmptyState } from "@/components/empty-state";
import { MatchCard } from "@/components/matches/match-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/session";
import { listDirectMatches } from "@/server/services/matching";

export const metadata: Metadata = { title: "Matches", robots: { index: false } };

async function Matches() {
  const actor = await requireUser("/matches");
  const matches = await listDirectMatches(actor.userId);
  if (!matches.length) {
    return (
      <EmptyState
        title="No swaps lined up yet."
        body="A match appears when someone has a book on your wishlist and wants one from your shelf. More wishes and more listed books mean more matches."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/wishlist">Add to your wishlist</Link>
            </Button>
            <Button asChild variant="quiet">
              <Link href="/books/new">List a book</Link>
            </Button>
          </div>
        }
      />
    );
  }
  return (
    <ul className="space-y-6">
      {matches.map((m) => (
        <li key={m.id}>
          <MatchCard match={m} />
        </li>
      ))}
    </ul>
  );
}

export default function MatchesPage() {
  return (
    <Container className="max-w-3xl py-12 md:py-20">
      <Kicker>Direct swaps</Kicker>
      <h1 className="mt-3 mb-3 type-h1">Your matches</h1>
      <p className="mb-10 type-lede">Readers who have a book you want, and want one of yours.</p>
      <Suspense fallback={<Skeleton className="h-80 w-full" />}>
        <Matches />
      </Suspense>
    </Container>
  );
}
