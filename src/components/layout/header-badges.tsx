"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, MessageCircle } from "lucide-react";
import { unreadCountsAction } from "@/server/actions/messaging";

const POLL_MS = 30_000;

/** Messages + notifications icons with unread badges that stay fresh without a reload. */
export function HeaderBadges({
  initial,
}: {
  initial: { notifications: number; messages: number };
}) {
  const [counts, setCounts] = useState(initial);
  const pathname = usePathname();

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const c = await unreadCountsAction();
      if (alive && c) setCounts(c);
    };
    void refresh(); // also re-checks after every navigation
    const id = setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [pathname]);

  return (
    <>
      <IconLink href="/messages" label="Messages" count={counts.messages}>
        <MessageCircle className="size-5" strokeWidth={1.6} />
      </IconLink>
      <IconLink href="/notifications" label="Notifications" count={counts.notifications}>
        <Bell className="size-5" strokeWidth={1.6} />
      </IconLink>
    </>
  );
}

function IconLink({
  href,
  label,
  count,
  children,
}: {
  href: "/messages" | "/notifications";
  label: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={count ? `${label}, ${count} unread` : label}
      className="relative grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink"
    >
      {children}
      {count > 0 && (
        <span className="absolute top-1 right-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-clay px-1 text-[0.625rem] font-semibold text-ink">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}
