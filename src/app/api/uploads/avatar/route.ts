import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { AVATAR_RULES, RATE_LIMITS } from "@/config/security";
import { checkRateLimit, retryMessage } from "@/server/infra/rate-limit";
import { rateKey } from "@/server/infra/request";
import {
  jsonError,
  jsonOk,
  readUploadedFile,
  requireRouteUser,
} from "@/server/infra/route-helpers";
import { ServiceError } from "@/server/services/errors";
import { processAvatar } from "@/server/services/images";
import { setAvatar, userTag } from "@/server/services/profiles";
import { logError } from "@/server/infra/logger";

/** POST multipart/form-data with an `avatar` file → { ok, data: { url } } */
export async function POST(req: NextRequest) {
  const who = await requireRouteUser(req);
  if ("response" in who) return who.response;

  const limited = await checkRateLimit(
    rateKey("avatar:user", who.userId),
    RATE_LIMITS.avatarUploadPerUser,
  );
  if (!limited.ok)
    return jsonError("RATE_LIMITED", retryMessage(limited.retryAfterSeconds), {
      "Retry-After": String(limited.retryAfterSeconds),
    });

  const file = await readUploadedFile(req, "avatar", AVATAR_RULES.maxBytes);
  if ("error" in file) return jsonError("VALIDATION", file.error!);

  try {
    const webp = await processAvatar(file.buffer);
    const { url } = await setAvatar({ userId: who.userId }, webp);
    revalidateTag(userTag(who.userId), { expire: 0 });
    return jsonOk({ url });
  } catch (e) {
    if (e instanceof ServiceError) return jsonError(e.code, e.message);
    logError(e, "avatar upload failed");
    return jsonError("INTERNAL", "We couldn’t save that photo. Please try again.");
  }
}
