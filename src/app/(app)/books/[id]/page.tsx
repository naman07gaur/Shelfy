import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { Handshake, MapPin, Package } from "lucide-react";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { BookCover } from "@/components/book/book-cover";
import { ConditionScale } from "@/components/book/condition-scale";
import { CreditChip } from "@/components/book/credit-chip";
import { Gallery } from "@/components/listing/gallery";
import { OwnerControls } from "@/components/listing/owner-controls";
import { WishButton } from "@/components/discover/wish-button";
import { matchForListing } from "@/server/services/matching";
import { isBookWished } from "@/server/services/wishlist";
import { RequestBook } from "@/components/exchange/request-book";
import { ReportButton } from "@/components/trust/report-button";
import { myExchangeForListing } from "@/server/services/exchange-queries";
import { getWallet } from "@/server/services/wallet";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Skeleton } from "@/components/ui/skeleton";
import { getActor } from "@/server/auth/session";
import { db } from "@/server/infra/db";
import { haversineKm } from "@/server/domain/distance";
import {
  getListingDetail,
  isPubliclyVisible,
  type ListingDetail,
} from "@/server/services/listing-queries";
import { getCondition } from "@/lib/conditions";
import { formatDistance, formatRupees, possessive } from "@/lib/format";

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export async function generateMetadata(props: PageProps<"/books/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const l = await getListingDetail(id);
  if (!l || !isPubliclyVisible(l)) return { title: "Book not found", robots: { index: false } };
  return {
    title: `${l.title} by ${l.author}`,
    description: `${getCondition(l.condition).label} copy on ${possessive(l.owner.firstName)} shelf in ${l.area.name}, ${l.area.city}. ${l.creditValue} credits on Shelfy.`,
    openGraph: l.images[0] ? { images: [{ url: l.images[0].medium }] } : undefined,
  };
}

const STATUS_NOTE: Record<string, { tone: "clay" | "sage" | "neutral"; text: string }> = {
  PAUSED: { tone: "clay", text: "Paused. Only you can see this listing until you resume it." },
  RESERVED: { tone: "neutral", text: "Reserved. This book is on its way to another reader." },
  EXCHANGED: { tone: "sage", text: "This book has found its next reader." },
  HIDDEN: { tone: "clay", text: "Hidden by Shelfy’s moderators. Only you can see it." },
  REJECTED: { tone: "clay", text: "This listing wasn’t approved. Only you can see it." },
  REMOVED: { tone: "neutral", text: "You removed this listing." },
};

/** What the current viewer can do here. Reads the session, so it streams in separately. */
async function ViewerPanel({ listing }: { listing: ListingDetail }) {
  const actor = await getActor();
  if (actor?.userId === listing.ownerId) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-ink-2">This is your listing.</p>
        <OwnerControls id={listing.id} status={listing.status} />
      </div>
    );
  }
  // A reader with a request or swap on this book goes straight to it, whatever its status.
  const mine = actor ? await myExchangeForListing(actor.userId, listing.id) : null;
  if (mine) {
    return (
      <Callout tone="sage" className="flex flex-wrap items-center justify-between gap-3">
        <span>You have an exchange in progress for this book.</span>
        <Link
          href={`/exchanges/${mine.id}` as Route}
          className="font-medium underline underline-offset-2"
        >
          View your exchange
        </Link>
      </Callout>
    );
  }
  if (listing.status !== "AVAILABLE") return null;

  let distance: string | null = null;
  let wished = false;
  let available = 0;
  let match: Awaited<ReturnType<typeof matchForListing>> = null;
  if (actor) {
    const [viewer, w, m, wallet] = await Promise.all([
      db.userProfile.findUnique({
        where: { userId: actor.userId },
        select: { area: { select: { lat: true, lng: true } } },
      }),
      isBookWished(actor.userId, listing.bookId),
      matchForListing(actor.userId, listing.id),
      getWallet(actor.userId),
    ]);
    if (viewer?.area) distance = formatDistance(haversineKm(viewer.area, listing.area));
    wished = w;
    match = m;
    available = wallet.available;
  }
  return (
    <div className="space-y-4">
      {distance && (
        <p className="text-sm text-ink-2">
          About {distance.replace("~", "")} from your neighbourhood.
        </p>
      )}
      {match && (
        <Callout tone="sage" role="status">
          <strong className="font-medium">Looks like you’ve found a match!</strong>{" "}
          {listing.owner.firstName} wants your copy of <em>{match.mine.title}</em>.{" "}
          <Link href="/matches" className="font-medium underline underline-offset-2">
            See the swap
          </Link>
        </Callout>
      )}
      <div className="flex flex-wrap gap-2">
        {actor ? (
          <>
            <RequestBook
              listingId={listing.id}
              title={listing.title}
              creditValue={listing.creditValue}
              available={available}
              allowsMeetup={listing.allowsMeetup}
              allowsShipping={listing.allowsShipping}
            />
            <WishButton bookId={listing.bookId} initial={wished} />
          </>
        ) : (
          <Button asChild size="lg">
            <Link href={`/login?next=${encodeURIComponent(`/books/${listing.id}`)}` as Route}>
              Log in to request this book
            </Link>
          </Button>
        )}
      </div>
      {actor && (
        <p className="text-sm text-ink-2">
          You have {available} credits to spend. Credits are held when you request, and move only
          when you both confirm the handover.
        </p>
      )}
      {actor && <ReportButton type="LISTING" targetId={listing.id} className="-ml-3" />}
    </div>
  );
}

/** Non-public listings exist only for their owner; everyone else gets a 404. */
async function OwnerOnly({
  listing,
  children,
}: {
  listing: ListingDetail;
  children: React.ReactNode;
}) {
  const actor = await getActor();
  if (actor?.userId !== listing.ownerId) notFound();
  return children;
}

function ListingView({ listing: l }: { listing: ListingDetail }) {
  const note = STATUS_NOTE[l.status];
  const alt = `${l.title} by ${l.author}`;
  return (
    <article className="grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-14">
      <div className="md:sticky md:top-24 md:self-start">
        {l.images.length ? (
          <Gallery photos={l.images} alt={alt} />
        ) : (
          <BookCover title={l.title} author={l.author} seed={l.id} className="mx-auto w-2/3" />
        )}
      </div>

      <div className="min-w-0">
        <Kicker>{l.category.name}</Kicker>
        <h1 className="mt-3 type-h1 break-words">{l.title}</h1>
        <p className="mt-2 text-lg text-ink-2">{l.author}</p>

        {note && (
          <Callout tone={note.tone} className="mt-6" role="status">
            {note.text}
          </Callout>
        )}

        <div className="mt-8 flex flex-wrap items-end justify-between gap-4 border-y border-line py-6">
          <div>
            <p className="text-sm text-ink-2">Value</p>
            <CreditChip value={l.creditValue} size="lg" className="mt-1" />
          </div>
          <div className="text-right">
            <p className="text-sm text-ink-2">Condition</p>
            <ConditionScale condition={l.condition} className="mt-2 text-sm text-ink" />
          </div>
        </div>
        <p className="mt-3 text-sm text-ink-2">{getCondition(l.condition).description}</p>

        <div className="mt-8">
          <Suspense fallback={<Skeleton className="h-24 w-full" />}>
            <ViewerPanel listing={l} />
          </Suspense>
        </div>

        <Link
          href={`/u/${l.owner.handle}` as Route}
          className="mt-10 flex items-center gap-4 rounded-card border border-line bg-card p-4 transition-colors hover:border-line-strong"
        >
          <Avatar name={l.owner.name} seed={l.owner.handle} src={l.owner.avatarUrl} size={48} />
          <span className="min-w-0">
            <span className="block">
              From{" "}
              <em className="font-serif text-lg not-italic">{possessive(l.owner.firstName)}</em>{" "}
              shelf
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-2">
              <MapPin className="size-3.5" aria-hidden />
              {l.area.name}, {l.area.city}
              {l.owner.rating != null &&
                ` · ★ ${l.owner.rating.toFixed(1)} (${l.owner.ratingCount})`}
            </span>
          </span>
        </Link>

        <section className="mt-10" aria-labelledby="handover">
          <h2 id="handover" className="type-h3">
            Handover
          </h2>
          <ul className="mt-3 space-y-2 text-[0.9375rem]">
            {l.allowsMeetup && (
              <li className="flex items-center gap-2.5">
                <Handshake className="size-4 text-ink-2" aria-hidden /> Meet in person in{" "}
                {l.area.name}
              </li>
            )}
            {l.allowsShipping && (
              <li className="flex items-center gap-2.5">
                <Package className="size-4 text-ink-2" aria-hidden /> Can ship. Shipping and its
                cost are agreed between readers.
              </li>
            )}
          </ul>
        </section>

        {l.description && (
          <section className="mt-10" aria-labelledby="note">
            <h2 id="note" className="type-h3">
              A note from {l.owner.firstName}
            </h2>
            <p className="mt-3 leading-relaxed whitespace-pre-line">{l.description}</p>
          </section>
        )}

        <section className="mt-10" aria-labelledby="details">
          <h2 id="details" className="type-h3">
            Details
          </h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 text-[0.9375rem]">
            {l.edition && (
              <>
                <dt className="text-ink-2">Edition</dt>
                <dd>{l.edition}</dd>
              </>
            )}
            {l.publicationYear && (
              <>
                <dt className="text-ink-2">Published</dt>
                <dd>{l.publicationYear}</dd>
              </>
            )}
            <dt className="text-ink-2">Printed price</dt>
            <dd className="tabular">{formatRupees(l.mrpPaise)}</dd>
            <dt className="text-ink-2">Listed</dt>
            <dd>{dateFmt.format(new Date(l.publishedAt))}</dd>
          </dl>
          <p className="mt-4 text-sm text-ink-2">
            Suggested value based on the book’s original price and condition:{" "}
            {l.valuation.suggested} credits (owners can adjust within {l.valuation.min}–
            {l.valuation.max}).
          </p>
        </section>
      </div>
    </article>
  );
}

async function ListingBody({ params }: { params: PageProps<"/books/[id]">["params"] }) {
  const { id } = await params;
  const listing = await getListingDetail(id);
  if (!listing) notFound();
  if (!isPubliclyVisible(listing))
    return (
      <OwnerOnly listing={listing}>
        <ListingView listing={listing} />
      </OwnerOnly>
    );
  return <ListingView listing={listing} />;
}

function ListingSkeleton() {
  return (
    <div aria-hidden className="grid gap-10 md:grid-cols-[5fr_6fr]">
      <Skeleton className="aspect-[4/5] w-full" />
      <div className="space-y-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-20 w-full" />
      </div>
    </div>
  );
}

export default function ListingPage(props: PageProps<"/books/[id]">) {
  return (
    <Container className="max-w-6xl py-10 md:py-16">
      <Suspense fallback={<ListingSkeleton />}>
        <ListingBody params={props.params} />
      </Suspense>
    </Container>
  );
}
