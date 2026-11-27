import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { EmptyState } from "@/components/empty-state";
import { MiniBook } from "@/components/exchange/mini-book";
import { StatusPill } from "@/components/exchange/status-pill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/session";
import { listMyExchanges, type ExchangeTab } from "@/server/services/exchange-queries";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Exchanges", robots: { index: false } };

const TABS: { id: ExchangeTab; label: string }[] = [
  { id: "active", label: "In progress" },
  { id: "requests", label: "Requests" },
  { id: "history", label: "History" },
];

async function ExchangeList({
  searchParams,
}: {
  searchParams: PageProps<"/exchanges">["searchParams"];
}) {
  const actor = await requireUser("/exchanges");
  const raw = (await searchParams).tab;
  const tab: ExchangeTab = raw === "requests" || raw === "history" ? raw : "active";
  const items = await listMyExchanges(actor.userId, tab);

  return (
    <>
      <nav aria-label="Exchange tabs" className="mb-8 flex gap-1 rounded-full bg-paper-2 p-1">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={(t.id === "active" ? "/exchanges" : `/exchanges?tab=${t.id}`) as Route}
            aria-current={t.id === tab ? "page" : undefined}
            className={cn(
              "flex-1 rounded-full px-3 py-2 text-center text-sm font-medium text-ink-2 transition-colors",
              t.id === tab && "bg-card text-ink shadow-sm",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <EmptyState
          title="Your next book exchange could start here."
          body={
            tab === "requests"
              ? "Requests you send or receive appear here."
              : tab === "history"
                ? "Finished exchanges are kept here."
                : "Accepted exchanges you’re coordinating appear here."
          }
          action={
            <Button asChild>
              <Link href="/discover">Find a book</Link>
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {items.map((x) => (
            <li key={x.id}>
              <Link
                href={`/exchanges/${x.id}` as Route}
                className="block rounded-card border border-line bg-card p-4 transition-colors hover:border-line-strong sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm text-ink-2">
                    <span className="font-mono text-xs">{x.publicRef}</span>·
                    {x.type === "DIRECT"
                      ? "Swap"
                      : x.direction === "incoming"
                        ? `${x.other.firstName} wants your book`
                        : `From ${x.other.firstName}`}
                  </span>
                  <span className="flex items-center gap-2">
                    {x.needsMe && (
                      <span className="rounded-full bg-clay px-2 py-0.5 text-xs font-semibold text-ink">
                        Your turn
                      </span>
                    )}
                    <StatusPill status={x.status} />
                  </span>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {x.gets && (
                    <MiniBook
                      book={x.gets}
                      label="You get"
                      showValue={x.type === "CREDIT"}
                      link={false}
                    />
                  )}
                  {x.gives && (
                    <MiniBook
                      book={x.gives}
                      label="You give"
                      showValue={x.type === "CREDIT"}
                      link={false}
                    />
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function ExchangesPage(props: PageProps<"/exchanges">) {
  return (
    <Container className="max-w-3xl py-12 md:py-20">
      <Kicker>Exchanges</Kicker>
      <h1 className="mt-3 mb-8 type-h1">Books on the move</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <ExchangeList searchParams={props.searchParams} />
      </Suspense>
    </Container>
  );
}
