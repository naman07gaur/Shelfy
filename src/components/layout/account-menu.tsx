"use client";

import Link from "next/link";
import type { Route } from "next";
import { useTransition } from "react";
import { DropdownMenu } from "radix-ui";
import {
  ArrowLeftRight,
  Bookmark,
  BookPlus,
  LogOut,
  MessageCircle,
  Settings,
  ShieldCheck,
  Shuffle,
  UserRound,
  Wallet,
} from "lucide-react";
import { Avatar } from "@/components/profile/avatar";
import { logOutAction } from "@/server/actions/auth";

export type AccountSummary = {
  name: string;
  handle: string;
  avatarUrl: string | null;
  onboarded: boolean;
  isAdmin?: boolean;
};

const itemClass =
  "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-[0.9375rem] outline-none data-highlighted:bg-paper-2 [&_svg]:size-4 [&_svg]:text-ink-2";

export function AccountMenu({ account }: { account: AccountSummary }) {
  const [pending, startTransition] = useTransition();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="rounded-full ring-offset-2 ring-offset-paper outline-none focus-visible:ring-2 focus-visible:ring-sage">
        <Avatar name={account.name} seed={account.handle} src={account.avatarUrl} size={36} />
        <span className="sr-only">Your account</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 w-64 rounded-card border border-line bg-card p-1.5 shadow-lift data-[state=open]:animate-[fade-in_160ms_var(--ease-page)]"
        >
          <div className="px-3 pt-2 pb-3">
            <p className="truncate font-medium">{account.name}</p>
            <p className="truncate text-sm text-ink-2">@{account.handle}</p>
          </div>
          <DropdownMenu.Separator className="mx-1.5 mb-1 h-px bg-line" />
          {!account.onboarded && (
            <DropdownMenu.Item asChild className={itemClass}>
              <Link href="/onboarding">Finish setting up</Link>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href="/books/new">
              <BookPlus /> List a book
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href="/exchanges">
              <ArrowLeftRight /> Exchanges
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href="/messages">
              <MessageCircle /> Messages
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href="/wallet">
              <Wallet /> Wallet
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href="/wishlist">
              <Bookmark /> Wishlist
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href="/matches">
              <Shuffle /> Swap matches
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href={`/u/${account.handle}` as Route}>
              <UserRound /> Your profile
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href="/settings">
              <Settings /> Settings
            </Link>
          </DropdownMenu.Item>
          {account.isAdmin && (
            <DropdownMenu.Item asChild className={itemClass}>
              <Link href="/admin">
                <ShieldCheck /> Admin
              </Link>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="mx-1.5 my-1 h-px bg-line" />
          <DropdownMenu.Item
            className={itemClass}
            disabled={pending}
            onSelect={() => startTransition(() => logOutAction())}
          >
            <LogOut /> {pending ? "Logging out…" : "Log out"}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
