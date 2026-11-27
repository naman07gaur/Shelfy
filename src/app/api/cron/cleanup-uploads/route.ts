import type { NextRequest } from "next/server";
import { cronGuard, jsonOk } from "@/server/infra/route-helpers";
import { cleanupStagedImages } from "@/server/services/listings";

/** Deletes photos uploaded for listings that were never published. Run hourly. */
async function handle(req: NextRequest) {
  return cronGuard(req) ?? jsonOk({ deleted: await cleanupStagedImages() });
}

// Vercel Cron sends GET; other schedulers usually POST.
export { handle as GET, handle as POST };
