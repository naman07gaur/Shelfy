import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Pencil } from "lucide-react";
import { Container } from "@/components/layout/container";
import { Kicker } from "@/components/layout/section-heading";
import { EmptyState } from "@/components/empty-state";
import { BookCard } from "@/components/book/book-card";
import { getPublicShelf, loadShelf } from "@/server/services/listing-queries";
import { getPublicReviews } from "@/server/services/reviews";
import { ReportButton } from "@/components/trust/report-button";
import type { Route } from "next";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getActor } from "@/server/auth/session";
import { getPublicProfile, type PublicProfile } from "@/server/services/profiles";
import { possessive } from "@/lib/format";

const monthYear = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" });

export async function generateMetadata(props: PageProps<"/u/[handle]">): Promise<Metadata> {
  const { handle } = await props.params;
  const profile = await getPublicProfile(handle.toLowerCase());
  return {
    title: profile ? `${profile.name} (@${profile.handle})` : "Reader not found",
    // Profiles belong to private individuals: keep them out of search engines.
    robots: { index: false },
  };
}

/** Owner: edit. Other signed-in readers: report. Reads the session, so it streams separately. */
async function OwnerActions({ handle, userId }: { handle: string; userId: string }) {
  const actor = await getActor();
  if (!actor) return null;
  if (actor.handle !== handle) return <ReportButton type="USER" targetId={userId} />;
  return (
    <Button asChild variant="quiet" size="sm">
      <Link href="/settings">
        <Pencil /> Edit profile
      </Link>
    </Button>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="mt-1 font-serif text-3xl">{value}</dd>
    </div>
  );
}

function ProfileView({ profile }: { profile: PublicProfile }) {
  const place = [profile.area, profile.city].filter(Boolean).join(", ");
  return (
    <>
      <header className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-end sm:gap-8">
        <Avatar
          name={profile.name}
          seed={profile.handle}
          src={profile.avatarUrl}
          size={112}
          className="ring-4 ring-card"
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="type-h1 break-words">{profile.name}</h1>
              <p className="mt-1 text-ink-2">@{profile.handle}</p>
            </div>
            <Suspense fallback={null}>
              <OwnerActions handle={profile.handle} userId={profile.userId} />
            </Suspense>
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
            {place && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4" strokeWidth={1.6} aria-hidden />
                {place}
              </span>
            )}
            <span>Reader since {monthYear.format(new Date(profile.memberSince))}</span>
          </p>
        </div>
      </header>

      {profile.bio && (
        <p className="mt-8 max-w-[38em] text-lg leading-relaxed whitespace-pre-line">
          {profile.bio}
        </p>
      )}

      {profile.genres.length > 0 && (
        <section className="mt-8" aria-labelledby="genres-heading">
          <h2 id="genres-heading" className="sr-only">
            Favourite genres
          </h2>
          <ul className="flex flex-wrap gap-2">
            {profile.genres.map((g) => (
              <li
                key={g.slug}
                className="rounded-full border border-line bg-card px-3.5 py-1.5 text-sm"
              >
                {g.name}
              </li>
            ))}
          </ul>
        </section>
      )}

      <dl className="mt-10 grid grid-cols-2 gap-6 border-y border-line py-6 sm:max-w-md">
        <Stat value={profile.completedExchanges} label="Books passed on" />
        <Stat
          value={
            profile.rating ? (
              <>
                {profile.rating.average.toFixed(1)}
                <span className="ml-1.5 font-sans text-sm text-ink-2">
                  ({profile.rating.count} {profile.rating.count === 1 ? "review" : "reviews"})
                </span>
              </>
            ) : (
              <span className="text-xl text-ink-2">No reviews yet</span>
            )
          }
          label="Rating"
        />
      </dl>

      <section className="mt-14" aria-labelledby="shelf-heading">
        <Kicker>On the shelf</Kicker>
        <h2 id="shelf-heading" className="mt-3 mb-6 type-h2">
          {possessive(profile.name.split(" ")[0]!)} shelf
        </h2>
        <Suspense fallback={<ShelfSkeleton />}>
          <Shelf userId={profile.userId} handle={profile.handle} />
        </Suspense>
      </section>

      <section id="reviews" className="mt-14 scroll-mt-24" aria-labelledby="reviews-heading">
        <Kicker>From other readers</Kicker>
        <h2 id="reviews-heading" className="mt-3 mb-6 type-h2">
          Reviews
        </h2>
        <Suspense fallback={<Skeleton className="h-32 w-full" />}>
          <Reviews userId={profile.userId} />
        </Suspense>
      </section>
    </>
  );
}

/** The owner also sees paused listings; everyone else sees the cached public shelf. */
const reviewDate = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" });

async function Reviews({ userId }: { userId: string }) {
  const [reviews, actor] = await Promise.all([getPublicReviews(userId), getActor()]);
  if (!reviews.length)
    return <p className="text-ink-2">No reviews yet. Reviews appear after completed exchanges.</p>;
  return (
    <ul className="space-y-4">
      {reviews.map((r) => (
        <li key={r.id} className="rounded-card border border-line bg-card p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <Avatar
              name={r.reviewer.name}
              seed={r.reviewer.handle ?? r.id}
              src={r.reviewer.avatarUrl}
              size={36}
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {r.reviewer.handle ? (
                  <Link
                    href={`/u/${r.reviewer.handle}` as Route}
                    className="underline-offset-4 hover:underline"
                  >
                    {r.reviewer.name}
                  </Link>
                ) : (
                  r.reviewer.name
                )}
              </p>
              <p className="text-xs text-ink-2">
                {reviewDate.format(new Date(r.createdAt))} · {r.book}
              </p>
            </div>
            <span className="text-ochre" aria-label={`${r.rating} out of 5 stars`}>
              {"★".repeat(r.rating)}
              <span className="text-line-strong">{"★".repeat(5 - r.rating)}</span>
            </span>
          </div>
          {r.body && <p className="mt-3 leading-relaxed whitespace-pre-line">{r.body}</p>}
          {actor && actor.userId !== userId && (
            <ReportButton type="REVIEW" targetId={r.id} compact className="mt-2" />
          )}
        </li>
      ))}
    </ul>
  );
}

async function Shelf({ userId, handle }: { userId: string; handle: string }) {
  const actor = await getActor();
  const own = actor?.userId === userId;
  const books = own ? await loadShelf(userId, true) : await getPublicShelf(userId);
  if (!books.length) {
    return own ? (
      <EmptyState
        title="Your shelf is empty."
        body="List a book you’ve finished. When another reader takes it, you earn credits for your next read."
        action={
          <Button asChild>
            <Link href="/books/new">List a book</Link>
          </Button>
        }
      />
    ) : (
      <EmptyState
        title="No books on this shelf yet."
        body={`Books @${handle} lists will appear here.`}
      />
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      {books.map((b, i) => (
        <li key={b.id}>
          <BookCard book={b} href={`/books/${b.id}` as Route} priority={i < 2} />
        </li>
      ))}
    </ul>
  );
}

function ShelfSkeleton() {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="aspect-[4/5]" />
      ))}
    </div>
  );
}

async function ProfileBody({ params }: { params: PageProps<"/u/[handle]">["params"] }) {
  const { handle } = await params;
  const profile = await getPublicProfile(handle.toLowerCase());
  if (!profile) notFound();
  return <ProfileView profile={profile} />;
}

function ProfileSkeleton() {
  return (
    <div aria-hidden className="space-y-6">
      <div className="flex items-end gap-8">
        <Skeleton className="size-28 rounded-full" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-16 w-full max-w-xl" />
    </div>
  );
}

export default function ProfilePage(props: PageProps<"/u/[handle]">) {
  return (
    <Container className="max-w-4xl py-12 md:py-20">
      <Suspense fallback={<ProfileSkeleton />}>
        <ProfileBody params={props.params} />
      </Suspense>
    </Container>
  );
}
