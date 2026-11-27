import { db } from "@/server/infra/db";
import { createProfileForUser } from "@/server/services/profiles";
import { createListing } from "@/server/services/listings";
import { grant } from "@/server/services/wallet";
import type { ListingInput } from "@/lib/validation/listing";

const run = Math.random().toString(36).slice(2, 9);
let n = 0;

/** A verified, active reader with a profile and an empty wallet (optionally funded). */
export async function makeReader(name = "Test Reader", credits = 0) {
  const u = await db.user.create({
    data: { name, email: `f${n++}-${run}@example.test`, emailVerified: true },
  });
  await createProfileForUser(u.id, name);
  if (credits) await grant(u.id, credits, `fixture:${u.id}:${n++}`, "Test credits");
  return { userId: u.id, email: u.email };
}

let refs: { categoryId: string; areaId: string } | null = null;
async function defaults() {
  refs ??= {
    categoryId: (await db.bookCategory.findFirstOrThrow({ where: { slug: "fiction" } })).id,
    areaId: (await db.area.findFirstOrThrow({ where: { slug: "indiranagar" } })).id,
  };
  return refs;
}

/** A published listing (no photos), valued ₹599 Very Good = 300 credits unless overridden. */
export async function makeListing(owner: { userId: string }, o: Partial<ListingInput> = {}) {
  const d = await defaults();
  return createListing(owner, {
    title: `Fixture Book ${run} ${n++}`,
    author: "Test Author",
    categoryId: d.categoryId,
    edition: "",
    publicationYear: null,
    condition: "VERY_GOOD",
    mrpRupees: 599,
    creditValue: 300,
    description: "",
    imageIds: [],
    areaId: d.areaId,
    allowsMeetup: true,
    allowsShipping: true,
    ...o,
  });
}

/** A bare Exchange row (no side effects), for tests that need a real exchange id. */
export async function makeExchangeRow(initiatorId: string, listingId: string, ownerId: string) {
  return db.exchange.create({
    data: {
      publicRef: `T-${run}-${n++}`,
      type: "CREDIT",
      // Closed, so any number of rows can share an initiator and listing.
      status: "CANCELLED",
      creditAmount: 10,
      initiatorId,
      listingId,
      participants: {
        create: [
          { userId: initiatorId, role: "REQUESTER" },
          { userId: ownerId, role: "OWNER", givesListingId: listingId },
        ],
      },
    },
    select: { id: true },
  });
}
