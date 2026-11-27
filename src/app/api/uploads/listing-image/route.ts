import type { NextRequest } from "next/server";
import { RATE_LIMITS } from "@/config/security";
import { checkRateLimit, retryMessage } from "@/server/infra/rate-limit";
import { rateKey } from "@/server/infra/request";
import {
  jsonError,
  jsonOk,
  readUploadedFile,
  requireRouteUser,
} from "@/server/infra/route-helpers";
import { loadPlatformConfig } from "@/server/services/config";
import { ServiceError } from "@/server/services/errors";
import { stageListingImage } from "@/server/services/listings";
import { logError } from "@/server/infra/logger";

/**
 * POST multipart/form-data with an `image` file → { ok, data: { id, url, width, height } }.
 * The photo is staged under the user and attached when the listing is saved.
 */
export async function POST(req: NextRequest) {
  const who = await requireRouteUser(req);
  if ("response" in who) return who.response;

  const limited = await checkRateLimit(
    rateKey("listing-image:user", who.userId),
    RATE_LIMITS.listingImageUploadPerUser,
  );
  if (!limited.ok)
    return jsonError("RATE_LIMITED", retryMessage(limited.retryAfterSeconds), {
      "Retry-After": String(limited.retryAfterSeconds),
    });

  const config = await loadPlatformConfig();
  const file = await readUploadedFile(req, "image", config["listing.maxPhotoBytes"]);
  if ("error" in file) return jsonError("VALIDATION", file.error!);

  try {
    return jsonOk(await stageListingImage({ userId: who.userId }, file.buffer));
  } catch (e) {
    if (e instanceof ServiceError) return jsonError(e.code, e.message);
    logError(e, "listing image upload failed");
    return jsonError("INTERNAL", "We couldn’t save that photo. Please try again.");
  }
}
