import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { Container } from "@/components/layout/container";
import { ListingFlowLoader } from "@/components/listing/listing-flow-loader";
import { FlowSkeleton } from "@/components/listing/flow-skeleton";
import { Callout } from "@/components/ui/callout";
import { requireUser } from "@/server/auth/session";
import { loadListingForEdit } from "@/server/services/listing-queries";

export const metadata: Metadata = { title: "Edit listing", robots: { index: false } };

async function EditListing({ params }: { params: PageProps<"/books/[id]/edit">["params"] }) {
  const { id } = await params;
  const actor = await requireUser(`/books/${id}/edit`);
  const listing = await loadListingForEdit(actor, id);
  // Someone else's listing looks the same as a missing one.
  if (!listing) notFound();
  if (listing.status !== "AVAILABLE" && listing.status !== "PAUSED") {
    return (
      <Callout tone="clay" className="mx-auto max-w-xl">
        This listing can’t be edited right now.{" "}
        <Link href={`/books/${id}` as Route} className="font-medium underline underline-offset-2">
          Back to the listing
        </Link>
      </Callout>
    );
  }
  return <ListingFlowLoader userId={actor.userId} initial={listing.values} edit={listing} />;
}

export default function EditListingPage(props: PageProps<"/books/[id]/edit">) {
  return (
    <Container className="py-12 md:py-20">
      <Suspense fallback={<FlowSkeleton />}>
        <EditListing params={props.params} />
      </Suspense>
    </Container>
  );
}
