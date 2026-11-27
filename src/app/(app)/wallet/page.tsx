import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookmarkGlyph } from "@/components/brand/bookmark-glyph";
import { EmptyState } from "@/components/empty-state";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { WalletHistory } from "@/components/wallet/history";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/session";
import {
  getWallet,
  grantStarterCredits,
  listCreditPackages,
  listWalletHistory,
} from "@/server/services/wallet";
import { formatCredits, formatRupees } from "@/lib/format";

export const metadata: Metadata = { title: "Wallet", robots: { index: false } };

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="tabular mt-1 font-serif text-2xl">{formatCredits(value)}</dd>
    </div>
  );
}

async function WalletBody() {
  const actor = await requireUser("/wallet");
  // Self-healing for readers verified before wallets existed (idempotent).
  await grantStarterCredits(actor.userId);
  const [wallet, history, packages] = await Promise.all([
    getWallet(actor.userId),
    listWalletHistory(actor.userId),
    listCreditPackages(),
  ]);

  return (
    <div className="space-y-14">
      <section
        aria-labelledby="balance-title"
        className="rounded-card border border-line bg-card p-6 sm:p-8"
      >
        <h2 id="balance-title" className="type-kicker">
          Available to spend
        </h2>
        <p className="mt-3 flex items-center gap-3 font-serif text-6xl leading-none">
          <BookmarkGlyph className="size-9" />
          <span className="tabular">{formatCredits(wallet.available)}</span>
          <span className="font-sans text-base text-ink-2">credits</span>
        </p>
        {wallet.reserved > 0 && (
          <Callout tone="clay" className="mt-6">
            {formatCredits(wallet.reserved)} credits are held for your requests. They return to you
            if a request doesn’t go ahead.
          </Callout>
        )}
        <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-line pt-6">
          <Stat label="Held" value={wallet.reserved} />
          <Stat label="Earned" value={wallet.totalEarned} />
          <Stat label="Spent" value={wallet.totalSpent} />
        </dl>
      </section>

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="mb-5 type-h2">
          Activity
        </h2>
        {history.items.length ? (
          <WalletHistory
            initial={history.items.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() }))}
            initialCursor={history.nextCursor}
          />
        ) : (
          <EmptyState
            title="Ready for your next read?"
            body="List a book to start earning credits."
            action={
              <Button asChild>
                <Link href="/books/new">List a book</Link>
              </Button>
            }
          />
        )}
      </section>

      <section aria-labelledby="packages-title">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="packages-title" className="type-h2">
            Buy credits
          </h2>
          <span className="rounded-full bg-paper-2 px-3 py-1 text-xs font-medium text-ink-2">
            Coming soon
          </span>
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {packages.map((p) => (
            <li
              key={p.id}
              className="rounded-card border border-dashed border-line-strong p-4 text-center"
            >
              <p className="flex items-center justify-center gap-1.5 font-serif text-2xl">
                <BookmarkGlyph />
                {formatCredits(p.credits)}
              </p>
              <p className="mt-1 text-sm text-ink-2">{formatRupees(p.pricePaise)}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-2">
          Buying credits isn’t available yet, so no payment can be taken. Credits are used only
          within Shelfy and can’t be withdrawn or exchanged for cash.
        </p>
      </section>
    </div>
  );
}

export default function WalletPage() {
  return (
    <Container className="max-w-3xl py-12 md:py-20">
      <Kicker>Wallet</Kicker>
      <h1 className="mt-3 mb-10 type-h1">Your credits</h1>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <WalletBody />
      </Suspense>
    </Container>
  );
}
