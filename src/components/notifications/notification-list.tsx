"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { Route } from "next";
import {
  Bell,
  Bookmark,
  ArrowLeftRight,
  Wallet,
  BookOpen,
  CheckCircle2,
  XCircle,
  MessageCircle,
  Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  loadMoreNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/server/actions/discovery";
import { cn } from "@/lib/cn";

export type NotificationRow = {
  id: string;
  type: string;
  href: string;
  title: string;
  body: string;
  read: boolean;
  when: string;
};

const ICONS: Record<string, typeof Bell> = {
  WISHLIST_MATCH: Bookmark,
  DIRECT_MATCH: ArrowLeftRight,
  CREDITS_RECEIVED: Wallet,
  CREDITS_RESERVED: Wallet,
  EXCHANGE_REQUESTED: BookOpen,
  EXCHANGE_ACCEPTED: CheckCircle2,
  CONFIRMATION_REQUESTED: CheckCircle2,
  EXCHANGE_COMPLETED: CheckCircle2,
  EXCHANGE_DECLINED: XCircle,
  EXCHANGE_CANCELLED: XCircle,
  NEW_MESSAGE: MessageCircle,
  NEW_REVIEW: Star,
};

export function NotificationList({
  items: initial,
  initialCursor,
}: {
  items: NotificationRow[];
  initialCursor: string | null;
}) {
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [pending, startTransition] = useTransition();
  const unread = items.some((i) => !i.read);
  return (
    <div>
      {unread && (
        <div className="mb-4 flex justify-end">
          <Button
            variant="link"
            size="sm"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await markAllNotificationsReadAction();
                setItems((prev) => prev.map((i) => ({ ...i, read: true })));
              })
            }
          >
            Mark all as read
          </Button>
        </div>
      )}
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-card">
        {items.map((n) => {
          const Icon = ICONS[n.type] ?? Bell;
          return (
            <li key={n.id}>
              <Link
                href={n.href as Route}
                prefetch={false}
                onClick={() => {
                  if (!n.read) void markNotificationReadAction(n.id);
                }}
                className={cn(
                  "flex w-full items-start gap-4 px-4 py-4 text-left transition-colors hover:bg-paper-2 sm:px-5",
                  !n.read && "bg-sage-tint/50",
                )}
              >
                <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-paper-2 text-ink-2">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={cn("font-medium", !n.read && "text-ink")}>
                      {!n.read && <span className="sr-only">Unread: </span>}
                      {n.title}
                    </span>
                    <span className="shrink-0 text-xs text-ink-2">{n.when}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-ink-2">{n.body}</span>
                </span>
                {!n.read && (
                  <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-clay" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {cursor && (
        <div className="mt-6 flex justify-center">
          <Button
            variant="quiet"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const page = await loadMoreNotificationsAction(cursor);
                setItems((prev) => [
                  ...prev,
                  ...page.items.filter((p) => !prev.some((x) => x.id === p.id)),
                ]);
                setCursor(page.nextCursor);
              })
            }
          >
            {pending ? "Loading…" : "Show older"}
          </Button>
        </div>
      )}
    </div>
  );
}
