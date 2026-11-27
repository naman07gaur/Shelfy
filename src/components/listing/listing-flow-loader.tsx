import { ListingFlow, type ListingDraft } from "./listing-flow";
import { listCategories } from "@/server/services/categories";
import { listCitiesWithAreas } from "@/server/services/locations";
import {
  getActiveValuationRule,
  getCategoryFactors,
  getPlatformConfig,
} from "@/server/services/config";
import type { ListingForEdit } from "@/server/services/listing-queries";

/** Loads reference data for the listing flow (all cached) and renders it. */
export async function ListingFlowLoader({
  userId,
  initial,
  edit,
}: {
  userId: string;
  initial: ListingDraft;
  edit?: ListingForEdit;
}) {
  const [rule, categoryFactors, categories, cities, config] = await Promise.all([
    getActiveValuationRule(),
    getCategoryFactors(),
    listCategories(),
    listCitiesWithAreas(),
    getPlatformConfig(),
  ]);
  return (
    <ListingFlow
      mode={edit ? "edit" : "create"}
      listingId={edit?.id}
      userId={userId}
      initial={initial}
      lockedValuation={edit?.lockedValuation}
      rule={rule}
      categoryFactors={categoryFactors}
      categories={categories}
      cities={cities}
      maxPhotos={config["listing.maxPhotos"]}
      maxPhotoBytes={config["listing.maxPhotoBytes"]}
    />
  );
}
