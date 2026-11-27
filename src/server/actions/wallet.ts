"use server";

import { getActor } from "@/server/auth/session";
import { listWalletHistory } from "@/server/services/wallet";

/** Next page of the signed-in reader's own history. */
export async function loadMoreHistoryAction(cursor: unknown) {
  const actor = await getActor();
  if (!actor || typeof cursor !== "string" || cursor.length > 200)
    return { items: [], nextCursor: null };
  const page = await listWalletHistory(actor.userId, cursor);
  return {
    ...page,
    items: page.items.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })),
  };
}
