import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getActor } from "@/server/auth/session";
import { db } from "@/server/infra/db";
import { storage } from "@/server/infra/storage";
import type { Route } from "next";
import { unreadCount } from "@/server/services/notifications";
import { getWallet } from "@/server/services/wallet";
import { unreadMessageCount } from "@/server/services/messaging";
import { HeaderBadges } from "./header-badges";
import { BookmarkGlyph } from "@/components/brand/bookmark-glyph";
import { formatCredits } from "@/lib/format";
import { AccountMenu, type AccountSummary } from "./account-menu";
import { BottomNav } from "./bottom-nav";
import { MobileMenu } from "./mobile-menu";

async function accountFor(userId: string): Promise<AccountSummary | null> {
  const p = await db.userProfile.findUnique({
    where: { userId },
    select: {
      handle: true,
      avatarKey: true,
      onboardingCompletedAt: true,
      user: { select: { name: true } },
    },
  });
  if (!p) return null;
  return {
    name: p.user.name,
    handle: p.handle,
    avatarUrl: p.avatarKey ? storage.url(p.avatarKey) : null,
    onboarded: Boolean(p.onboardingCompletedAt),
  };
}

/** Right side of the header. Reads the session, so it renders behind <Suspense>. */
export async function HeaderAccount() {
  const actor = await getActor();
  const account = actor ? await accountFor(actor.userId) : null;

  if (account && actor) {
    const [unread, unreadMessages, wallet] = await Promise.all([
      unreadCount(actor.userId),
      unreadMessageCount(actor.userId),
      getWallet(actor.userId),
    ]);
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/wallet"
          aria-label={`Wallet: ${formatCredits(wallet.available)} credits`}
          className="tabular inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-card px-3 text-sm font-semibold transition-colors hover:border-line-strong max-[380px]:hidden"
        >
          <BookmarkGlyph />
          {formatCredits(wallet.available)}
        </Link>
        <Button asChild size="sm" className="max-sm:hidden">
          <Link href="/books/new">List a book</Link>
        </Button>
        <HeaderBadges initial={{ notifications: unread, messages: unreadMessages }} />
        <AccountMenu account={{ ...account, isAdmin: actor.role === "ADMIN" }} />
        <MobileMenu signedIn />
        <BottomNav
          items={[
            { href: "/discover", label: "Discover", icon: "discover" },
            { href: "/wishlist", label: "Wishlist", icon: "wishlist" },
            { href: "/books/new", label: "List a book", icon: "list" },
            { href: "/exchanges", label: "Exchanges", icon: "exchanges" },
            { href: `/u/${account.handle}` as Route, label: "Profile", icon: "profile" },
          ]}
        />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Button asChild variant="ghost" size="sm" className="max-[380px]:hidden">
        <Link href="/login">Log in</Link>
      </Button>
      <Button asChild size="sm">
        <Link href="/signup">Join Shelfy</Link>
      </Button>
      <MobileMenu signedIn={false} />
    </div>
  );
}

/** Same footprint as the signed-out buttons, so the header doesn't jump. */
export function HeaderAccountFallback() {
  return <div aria-hidden className="h-9 w-[9.5rem] max-[380px]:w-24" />;
}
