import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { EmptyState } from "@/components/empty-state";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/session";
import { listConversations } from "@/server/services/messaging";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Messages", robots: { index: false } };

const short = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });

async function Inbox() {
  const actor = await requireUser("/messages");
  const convos = await listConversations(actor.userId);
  if (!convos.length)
    return (
      <EmptyState
        title="No conversations yet."
        body="Chat opens with the other reader once a request or swap is accepted."
        action={
          <Button asChild>
            <Link href="/discover">Find a book</Link>
          </Button>
        }
      />
    );
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
      {convos.map((c) => (
        <li key={c.exchangeId}>
          <Link
            href={`/exchanges/${c.exchangeId}#chat` as Route}
            className={cn(
              "flex items-center gap-4 px-4 py-4 transition-colors hover:bg-paper-2 sm:px-5",
              c.unread > 0 && "bg-sage-tint/40",
            )}
          >
            <Avatar
              name={c.other.firstName}
              seed={c.other.handle ?? c.exchangeId}
              src={c.other.avatarUrl}
              size={44}
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">
                  {c.other.firstName} <span className="font-normal text-ink-2">· {c.title}</span>
                </span>
                {c.last && (
                  <span className="tabular shrink-0 text-xs text-ink-2">
                    {short.format(new Date(c.last.at))}
                  </span>
                )}
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-3">
                <span className={cn("truncate text-sm", c.unread ? "text-ink" : "text-ink-2")}>
                  {c.last ? `${c.last.mine ? "You: " : ""}${c.last.body}` : "Say hello"}
                </span>
                {c.unread > 0 && (
                  <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-clay px-1.5 text-xs font-semibold text-ink">
                    <span className="sr-only">Unread: </span>
                    {c.unread}
                  </span>
                )}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function MessagesPage() {
  return (
    <Container className="max-w-2xl py-12 md:py-20">
      <Kicker>Messages</Kicker>
      <h1 className="mt-3 mb-8 type-h1">Conversations</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Inbox />
      </Suspense>
    </Container>
  );
}
