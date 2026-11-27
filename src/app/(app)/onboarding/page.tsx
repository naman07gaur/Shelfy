import { Suspense } from "react";
import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth/session";
import { listCategories } from "@/server/services/categories";
import { listCitiesWithAreas } from "@/server/services/locations";
import { getOwnProfile } from "@/server/services/profiles";
import { firstName } from "@/lib/format";

export const metadata: Metadata = { title: "Set up your shelf", robots: { index: false } };

async function Onboarding() {
  const actor = await requireUser("/onboarding");
  const [profile, categories, cities] = await Promise.all([
    getOwnProfile(actor),
    listCategories(),
    listCitiesWithAreas(),
  ]);
  return (
    <OnboardingFlow
      firstName={firstName(profile.name)}
      categories={categories}
      cities={cities}
      initial={{ genreIds: profile.genreIds, cityId: profile.cityId, areaId: profile.areaId }}
    />
  );
}

function OnboardingSkeleton() {
  return (
    <div className="mx-auto max-w-xl space-y-6" aria-hidden>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-12 w-4/5" />
      <Skeleton className="h-20 w-full" />
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Container className="py-14 md:py-24">
      <Suspense fallback={<OnboardingSkeleton />}>
        <Onboarding />
      </Suspense>
    </Container>
  );
}
