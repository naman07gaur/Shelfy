import "../helpers/email-capture";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { db } from "@/server/infra/db";
import { createProfileForUser } from "@/server/services/profiles";
import { ServiceError } from "@/server/services/errors";
import {
  cleanupStagedImages,
  createListing,
  pauseListing,
  removeListing,
  resumeListing,
  stageListingImage,
  updateListing,
  type ValuationSnapshot,
} from "@/server/services/listings";
import { isPubliclyVisible, loadListingDetail, loadShelf } from "@/server/services/listing-queries";
import {
  acceptExchange,
  confirmHandover,
  requestCreditExchange,
} from "@/server/services/exchanges";
import { makeReader } from "../helpers/fixtures";
import { defaultValuationRule } from "@/config/platform-config";
import type { ListingInput } from "@/lib/validation/listing";

const run = Date.now().toString(36);
let n = 0;
let categoryId: string;
let areaId: string;

async function makeUser(name = "Lister") {
  const user = await db.user.create({
    data: { name, email: `l${n++}-${run}@example.test`, emailVerified: true },
  });
  await createProfileForUser(user.id, name);
  return { userId: user.id, email: user.email };
}

let jpeg: Buffer;
async function photo(actor: { userId: string }) {
  return (await stageListingImage(actor, jpeg)).id;
}

async function codeOf(p: Promise<unknown>) {
  try {
    await p;
    return "NO_ERROR";
  } catch (e) {
    if (e instanceof ServiceError) return e.code;
    throw e;
  }
}

function input(overrides: Partial<ListingInput> & { imageIds: string[] }): ListingInput {
  return {
    title: "The Alchemist",
    author: "Paulo Coelho",
    categoryId,
    edition: "",
    publicationYear: 2014,
    condition: "VERY_GOOD",
    mrpRupees: 599,
    creditValue: 300,
    description: "Lovely copy.",
    areaId,
    allowsMeetup: true,
    allowsShipping: false,
    ...overrides,
  };
}

beforeAll(async () => {
  categoryId = (await db.bookCategory.findFirstOrThrow({ where: { slug: "fiction" } })).id;
  areaId = (await db.area.findFirstOrThrow({ where: { city: { slug: "bengaluru" } } })).id;
  jpeg = await sharp({ create: { width: 1200, height: 1800, channels: 3, background: "#526b55" } })
    .withExif({ IFD0: { Make: "TestPhone" } })
    .jpeg()
    .toBuffer();
});

describe("creating listings", () => {
  it("stores the server-computed valuation snapshot, the canonical book and ordered photos", async () => {
    const a = await makeUser();
    const [p1, p2] = [await photo(a), await photo(a)];
    const { id } = await createListing(a, input({ imageIds: [p2, p1] }));

    const l = await db.bookListing.findUniqueOrThrow({
      where: { id },
      include: { book: true, images: { orderBy: { position: "asc" } } },
    });
    expect(l.creditValue).toBe(300);
    expect(l.mrpPaise).toBe(59900);
    expect(l.valuationSnapshot as ValuationSnapshot).toMatchObject({
      ruleVersion: 1,
      suggested: 300,
      min: 270,
      max: 330,
      chosen: 300,
      categoryFactorPct: 100,
    });
    expect(l.book).toMatchObject({ titleKey: "alchemist", authorKey: "coelho paulo" });
    expect(l.images.map((i) => [i.id, i.position])).toEqual([
      [p2, 0],
      [p1, 1],
    ]);
    // EXIF stripped, three sizes, large never exceeds 1600px
    expect(l.images[0]!.height).toBe(1600);
  });

  it("shares one canonical book across spellings", async () => {
    const a = await makeUser();
    const x = await createListing(a, input({ imageIds: [await photo(a)] }));
    const y = await createListing(
      a,
      input({
        title: "the alchemist: a fable",
        author: "Coelho, Paulo",
        imageIds: [await photo(a)],
      }),
    );
    const [lx, ly] = await Promise.all(
      [x.id, y.id].map((id) => db.bookListing.findUniqueOrThrow({ where: { id } })),
    );
    expect(lx.bookId).toBe(ly.bookId);
    expect(ly.title).toBe("the alchemist: a fable"); // the owner's spelling is kept for display
  });

  it("rejects a credit value outside the band, whatever the client claims", async () => {
    const a = await makeUser();
    const img = await photo(a);
    expect(await codeOf(createListing(a, input({ creditValue: 331, imageIds: [img] })))).toBe(
      "OUT_OF_RANGE",
    );
    expect(await codeOf(createListing(a, input({ creditValue: 269, imageIds: [img] })))).toBe(
      "OUT_OF_RANGE",
    );
    expect(await codeOf(createListing(a, input({ creditValue: 9999, imageIds: [img] })))).toBe(
      "OUT_OF_RANGE",
    );
    expect(await codeOf(createListing(a, input({ creditValue: 330, imageIds: [img] })))).toBe(
      "NO_ERROR",
    );
  });

  it("enforces the MRP range from the active rule", async () => {
    const a = await makeUser();
    const img = await photo(a);
    expect(await codeOf(createListing(a, input({ mrpRupees: 49, imageIds: [img] })))).toBe(
      "VALIDATION",
    );
    expect(await codeOf(createListing(a, input({ mrpRupees: 10001, imageIds: [img] })))).toBe(
      "VALIDATION",
    );
  });

  it("refuses someone else's photos and too many photos", async () => {
    const a = await makeUser();
    const b = await makeUser();
    expect(await codeOf(createListing(a, input({ imageIds: [await photo(b)] })))).toBe(
      "VALIDATION",
    );
    const nine = await Promise.all(Array.from({ length: 9 }, () => photo(a)));
    expect(await codeOf(createListing(a, input({ imageIds: nine })))).toBe("VALIDATION");
    // A photo already attached to another listing can't be reused either.
    const first = await createListing(a, input({ imageIds: [nine[0]!] }));
    expect(first.id).toBeTruthy();
    expect(await codeOf(createListing(a, input({ imageIds: [nine[0]!] })))).toBe("VALIDATION");
  });

  it("requires a verified, active account", async () => {
    const a = await makeUser();
    const img = await photo(a);
    await db.user.update({ where: { id: a.userId }, data: { status: "SUSPENDED" } });
    expect(await codeOf(createListing(a, input({ imageIds: [img] })))).toBe("SUSPENDED");
  });
});

describe("editing and state guards", () => {
  it("only the owner can edit; others get NOT_FOUND", async () => {
    const a = await makeUser();
    const b = await makeUser();
    const { id } = await createListing(a, input({ imageIds: [await photo(a)] }));
    expect(await codeOf(updateListing(b, id, input({ imageIds: [await photo(b)] })))).toBe(
      "NOT_FOUND",
    );
    expect(await codeOf(pauseListing(b, id))).toBe("NOT_FOUND");
    expect(await codeOf(removeListing(b, id))).toBe("NOT_FOUND");
  });

  it("re-orders, adds and drops photos on edit", async () => {
    const a = await makeUser();
    const [p1, p2, p3] = [await photo(a), await photo(a), await photo(a)];
    const { id } = await createListing(a, input({ imageIds: [p1, p2] }));
    await updateListing(a, id, input({ imageIds: [p3, p1] }));
    const imgs = await db.bookImage.findMany({
      where: { listingId: id },
      orderBy: { position: "asc" },
    });
    expect(imgs.map((i) => i.id)).toEqual([p3, p1]);
    expect(await db.bookImage.findUnique({ where: { id: p2 } })).toBeNull();
  });

  it("blocks edits and removal while reserved or exchanged", async () => {
    const a = await makeUser();
    const img = await photo(a);
    const { id } = await createListing(a, input({ imageIds: [img], allowsShipping: true }));
    // A real exchange reserves it, then completes it.
    const requester = await makeReader("Requester", 500);
    const ex = await requestCreditExchange(requester, {
      listingId: id,
      method: "MEETUP",
      note: "",
    });
    await acceptExchange(a, ex.id);
    expect((await db.bookListing.findUniqueOrThrow({ where: { id } })).status).toBe("RESERVED");
    expect(await codeOf(updateListing(a, id, input({ imageIds: [img] })))).toBe("INVALID_STATE");
    expect(await codeOf(removeListing(a, id))).toBe("INVALID_STATE");
    expect(await codeOf(pauseListing(a, id))).toBe("INVALID_STATE");
    await confirmHandover(a, ex.id);
    await confirmHandover(requester, ex.id);
    expect((await db.bookListing.findUniqueOrThrow({ where: { id } })).status).toBe("EXCHANGED");
    expect(await codeOf(updateListing(a, id, input({ imageIds: [img] })))).toBe("INVALID_STATE");
  });

  it("pauses, resumes and removes, idempotently", async () => {
    const a = await makeUser();
    const { id } = await createListing(a, input({ imageIds: [await photo(a)] }));
    await pauseListing(a, id);
    await pauseListing(a, id);
    let d = (await loadListingDetail(id))!;
    expect(d.status).toBe("PAUSED");
    expect(isPubliclyVisible(d)).toBe(false);
    expect((await loadShelf(a.userId, false)).map((c) => c.id)).not.toContain(id);
    expect((await loadShelf(a.userId, true)).find((c) => c.id === id)?.badge).toBe("Paused");

    await resumeListing(a, id);
    d = (await loadListingDetail(id))!;
    expect(isPubliclyVisible(d)).toBe(true);

    await removeListing(a, id);
    expect(await codeOf(resumeListing(a, id))).toBe("INVALID_STATE");
    expect((await loadShelf(a.userId, true)).map((c) => c.id)).not.toContain(id);
  });
});

describe("valuation rule versions", () => {
  let newVersion: number;
  afterAll(async () => {
    // Restore rule 1 as the active rule for other test files.
    await db.$transaction([
      db.valuationRule.updateMany({ where: { isActive: true }, data: { isActive: false } }),
      db.valuationRule.update({ where: { version: 1 }, data: { isActive: true } }),
    ]);
    if (newVersion) {
      await db.bookListing.deleteMany({ where: { valuationRuleVersion: newVersion } });
      await db.valuationRule.delete({ where: { version: newVersion } });
    }
  });

  it("keeps the original band when price inputs are unchanged, and revalues when they change", async () => {
    const a = await makeUser();
    const img = await photo(a);
    const { id } = await createListing(a, input({ imageIds: [img] }));

    // Admin activates a stingier rule (Very Good 40%).
    newVersion =
      ((await db.valuationRule.aggregate({ _max: { version: true } }))._max.version ?? 1) + 1;
    const base = defaultValuationRule(newVersion);
    await db.$transaction([
      db.valuationRule.updateMany({ where: { isActive: true }, data: { isActive: false } }),
      db.valuationRule.create({
        data: {
          ...base,
          conditionFactorsPct: { ...base.conditionFactorsPct, VERY_GOOD: 40 },
          isActive: true,
        },
      }),
    ]);

    // Description-only edit: 330 is still allowed under the original rule-1 band.
    await updateListing(a, id, input({ imageIds: [img], creditValue: 330, description: "Edited" }));
    let l = await db.bookListing.findUniqueOrThrow({ where: { id } });
    expect([l.valuationRuleVersion, l.creditValue]).toEqual([1, 330]);

    // Changing condition revalues under the new rule: ₹599 × Good 40% → 240 (210–270).
    expect(
      await codeOf(
        updateListing(a, id, input({ imageIds: [img], condition: "GOOD", creditValue: 330 })),
      ),
    ).toBe("OUT_OF_RANGE");
    await updateListing(a, id, input({ imageIds: [img], condition: "GOOD", creditValue: 240 }));
    l = await db.bookListing.findUniqueOrThrow({ where: { id } });
    expect(l.valuationRuleVersion).toBe(newVersion);
  });

  it("allows only one active rule (database constraint)", async () => {
    await expect(
      db.valuationRule.update({ where: { version: 1 }, data: { isActive: true } }),
    ).rejects.toThrow();
  });
});

describe("privacy and cleanup", () => {
  it("listing detail exposes no owner email or full name", async () => {
    const a = await makeUser("Meenakshi Sundaram");
    const { id } = await createListing(a, input({ imageIds: [await photo(a)] }));
    const json = JSON.stringify(await loadListingDetail(id));
    expect(json).not.toContain(a.email);
    expect(json).not.toContain("Sundaram");
    expect(json).toContain("Meenakshi S.");
  });

  it("removes stale staged photos but never attached ones", async () => {
    const a = await makeUser();
    const staged = await photo(a);
    const attached = await photo(a);
    await createListing(a, input({ imageIds: [attached] }));
    await db.bookImage.updateMany({
      where: { id: { in: [staged, attached] } },
      data: { createdAt: new Date(Date.now() - 48 * 3_600_000) },
    });
    expect(await cleanupStagedImages()).toBeGreaterThanOrEqual(1);
    expect(await db.bookImage.findUnique({ where: { id: staged } })).toBeNull();
    expect(await db.bookImage.findUnique({ where: { id: attached } })).not.toBeNull();
  });
});
