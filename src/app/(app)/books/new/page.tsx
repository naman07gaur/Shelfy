import { Suspense } from "react";
import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { ListingFlowLoader } from "@/components/listing/listing-flow-loader";
import { FlowSkeleton } from "@/components/listing/flow-skeleton";
import { requireUser } from "@/server/auth/session";
import { getOwnProfile } from "@/server/services/profiles";

export const metadata: Metadata = { title: "List a book", robots: { index: false } };

async function NewListing() {
  const actor = await requireUser("/books/new");
  const profile = await getOwnProfile(actor);
  return (
    <ListingFlowLoader
      userId={actor.userId}
      initial={{
        images: [],
        title: "",
        author: "",
        categoryId: "",
        edition: "",
        publicationYear: "",
        condition: "",
        mrpRupees: "",
        creditValue: null,
        description: "",
        cityId: profile.cityId,
        areaId: profile.areaId,
        allowsMeetup: true,
        allowsShipping: false,
      }}
    />
  );
}

export default function NewListingPage() {
  return (
    <Container className="py-12 md:py-20">
      <Suspense fallback={<FlowSkeleton />}>
        <NewListing />
      </Suspense>
    </Container>
  );
}
