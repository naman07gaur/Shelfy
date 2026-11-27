import { Suspense } from "react";
import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { WishlistView } from "@/components/wishlist/wishlist-view";
import { requireUser } from "@/server/auth/session";
import { listWishlist } from "@/server/services/wishlist";

export const metadata: Metadata = { title: "Your wishlist", robots: { index: false } };

async function Wishlist({
  searchParams,
}: {
  searchParams: PageProps<"/wishlist">["searchParams"];
}) {
  const actor = await requireUser("/wishlist");
  const { add } = await searchParams;
  const items = await listWishlist(actor.userId);
  return (
    <WishlistView
      items={items}
      initialTitle={typeof add === "string" ? add.slice(0, 200) : undefined}
    />
  );
}

export default function WishlistPage(props: PageProps<"/wishlist">) {
  return (
    <Container className="max-w-3xl py-12 md:py-20">
      <Kicker>Wishlist</Kicker>
      <h1 className="mt-3 mb-10 type-h1">Books you’re hoping for.</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Wishlist searchParams={props.searchParams} />
      </Suspense>
    </Container>
  );
}
