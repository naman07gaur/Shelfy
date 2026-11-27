import type { NextRequest } from "next/server";
import { cronGuard, jsonOk } from "@/server/infra/route-helpers";
import { expireDueExchanges } from "@/server/services/exchanges";

/** Unanswered requests and swap proposals past their expiry → EXPIRED, credits returned. Run hourly. */
async function handle(req: NextRequest) {
  const denied = cronGuard(req);
  if (denied) return denied;
  return jsonOk({ expired: await expireDueExchanges() });
}

// Expiring a request never changes a book's status, so no listing caches need refreshing.
export { handle as GET, handle as POST };
