import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { cronGuard, jsonOk } from "@/server/infra/route-helpers";
import { autoCompleteDueExchanges } from "@/server/services/exchanges";
import { listingTag } from "@/server/services/listing-queries";
import { LISTINGS_TAG } from "@/server/services/search";

/** Decision 8.3: complete exchanges N days after the first confirmation, unless disputed. Run hourly. */
async function handle(req: NextRequest) {
  const denied = cronGuard(req);
  if (denied) return denied;
  const result = await autoCompleteDueExchanges();
  for (const id of result.affectedListings) revalidateTag(listingTag(id), { expire: 0 });
  if (result.affectedListings.length) revalidateTag(LISTINGS_TAG, { expire: 0 });
  return jsonOk({ completed: result.completed });
}

export { handle as GET, handle as POST };
