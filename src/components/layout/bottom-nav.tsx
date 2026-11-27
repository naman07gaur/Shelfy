"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, Bookmark, Plus, Search, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";

export type BottomNavItem = {
  href: Route;
  label: string;
  icon: "discover" | "wishlist" | "list" | "exchanges" | "profile";
};

const ICONS = {
  discover: Search,
  wishlist: Bookmark,
  list: Plus,
  exchanges: ArrowLeftRight,
  profile: UserRound,
} as const;

/**
 * Mobile bottom navigation for signed-in users (mounted by HeaderAccount).
 * "List a book" sits in the centre: the action the community depends on.
 * `items` is injected so routes can be wired as each phase lands.
 */
const subscribe = () => () => {};

export function BottomNav({ items, className }: { items: BottomNavItem[]; className?: string }) {
  const pathname = usePathname();
  // Rendered into <body>: inside the sticky, backdrop-blurred header, `position: fixed`
  // would be relative to the header instead of the screen.
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!mounted) return null;
  return createPortal(
    <nav
      aria-label="App"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden",
        className,
      )}
    >
      <ul className="mx-auto flex h-16 max-w-md items-center justify-around">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          if (item.icon === "list") {
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-label={item.label}
                  className="grid size-12 place-items-center rounded-full bg-sage text-white shadow-lift transition-transform active:scale-95"
                >
                  <Icon className="size-5" strokeWidth={1.8} />
                </Link>
              </li>
            );
          }
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-w-14 flex-col items-center gap-1 py-1 text-[0.6875rem] font-medium text-ink-2 transition-colors",
                  active && "text-sage",
                )}
              >
                <Icon className="size-5" strokeWidth={1.6} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>,
    document.body,
  );
}
