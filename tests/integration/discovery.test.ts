import "../helpers/email-capture";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/infra/db";
import { createProfileForUser } from "@/server/services/profiles";
import { createListing, pauseListing, resumeListing } from "@/server/services/listings";
import { loadViewer, searchListings, suggestBooks, toPrefixQuery } from "@/server/services/search";
import { addWish, listWishlist, removeWish } from "@/server/services/wishlist";
import {
  dismissDirectMatch,
  listDirectMatches,
  onListingAvailable,
} from "@/server/services/matching";
import type { ListingInput } from "@/lib/validation/listing";

// A per-run marker keeps assertions independent of data from earlier runs.
const run = `q${Math.random().toString(36).slice(2, 11)}`;
let n = 0;
let cats: Record<string, string>;
let areas: Record<string, { id: string; cityId: string }>;

async function reader(name: string, area = "indiranagar") {
  const u = await db.user.create({
    data: { name, email: `d${n++}-${run}@example.test`, emailVerified: true },
  });
  await createProfileForUser(u.id, name);
  await db.userProfile.update({
    where: { userId: u.id },
    data: { areaId: areas[area]!.id, cityId: areas[area]!.cityId },
  });
  return { userId: u.id };
}

async function list(
  owner: { userId: string },
  o: Partial<ListingInput> & { title: string; author: string },
) {
  return createListing(owner, {
    categoryId: cats.fiction!,
    edition: "",
    publicationYear: null,
    condition: "VERY_GOOD",
    mrpRupees: 599,
    creditValue: 300,
    description: "",
    imageIds: [],
    areaId: areas.indiranagar!.id,
    allowsMeetup: true,
    allowsShipping: false,
    ...o,
  });
}

const ids = (r: { items: { id: string }[] }) => r.items.map((i) => i.id);

beforeAll(async () => {
  cats = Object.fromEntries((await db.bookCategory.findMany()).map((c) => [c.slug, c.id]));
  const rows = await db.area.findMany({
    where: { slug: { in: ["indiranagar", "koramangala", "whitefield", "kothrud"] } },
    select: { id: true, slug: true, cityId: true },
  });
  areas = Object.fromEntries(rows.map((a) => [a.slug, { id: a.id, cityId: a.cityId }]));
});

describe("search", () => {
  let deep: string, atomic: string, prog: string, paused: string, mine: string, far: string;
  let viewer: Awaited<ReturnType<typeof loadViewer>>;

  beforeAll(async () => {
    const owner = await reader("Owner One", "koramangala");
    const me = await reader("Search Viewer", "indiranagar");
    viewer = await loadViewer(me.userId);
    deep = (
      await list(owner, {
        title: `Deep Work ${run}`,
        author: "Cal Newport",
        mrpRupees: 499,
        creditValue: 250,
      })
    ).id;
    atomic = (
      await list(owner, {
        title: `Atomic Habits ${run}`,
        author: "James Clear",
        allowsShipping: true,
        allowsMeetup: false,
        condition: "LIKE_NEW",
        mrpRupees: 799,
        creditValue: 480,
      })
    ).id;
    prog = (
      await list(owner, {
        title: `Clean Code ${run}`,
        author: "Robert Martin",
        categoryId: cats.programming,
        areaId: areas.whitefield!.id,
      })
    ).id;
    paused = (await list(owner, { title: `Paused Book ${run}`, author: "Nobody" })).id;
    await pauseListing(owner, paused);
    mine = (await list(me, { title: `My Own Book ${run}`, author: "Me" })).id;
    far = (
      await list(owner, {
        title: `Pune Book ${run}`,
        author: "Far Away",
        areaId: areas.kothrud!.id,
      })
    ).id;
  });

  it("builds prefix queries from free text", () => {
    expect(toPrefixQuery("Deep wor")).toBe("deep:* & wor:*");
    expect(toPrefixQuery("  café!! ")).toBe("cafe:*");
    expect(toPrefixQuery("!!!")).toBeNull();
  });

  it("finds by partial title, by author, and despite a typo", async () => {
    expect(ids(await searchListings({ q: `deep wor ${run}` }, viewer))).toContain(deep);
    expect(ids(await searchListings({ q: `cal newp ${run}` }, viewer))).toContain(deep);
    const typo = ids(await searchListings({ q: "atomik habbits" }, viewer));
    expect(typo).toContain(atomic);
  });

  it("doesn't let one matching word drag in unrelated books", async () => {
    expect(ids(await searchListings({ q: `Tamas ${run}` }, viewer))).toEqual([]);
    expect(ids(await searchListings({ q: `atomik habbits ${run}` }, viewer))).toContain(atomic);
  });

  it("matches a category by name", async () => {
    const r = ids(await searchListings({ q: "Programming" }, viewer));
    expect(r).toContain(prog);
  });

  it("never shows paused listings or the viewer's own books", async () => {
    const r = ids(await searchListings({ q: run }, viewer));
    expect(r).toEqual(expect.arrayContaining([deep, atomic, prog, far]));
    expect(r).not.toContain(paused);
    expect(r).not.toContain(mine);
    // Signed out, your own books do appear.
    expect(ids(await searchListings({ q: run }, null))).toContain(mine);
  });

  it("filters by category, condition, credit range, method and city", async () => {
    expect(ids(await searchListings({ q: run, category: ["programming"] }, viewer))).toEqual([
      prog,
    ]);
    expect(ids(await searchListings({ q: run, condition: ["LIKE_NEW"] }, viewer))).toEqual([
      atomic,
    ]);
    expect(ids(await searchListings({ q: run, min: 400 }, viewer))).toEqual([atomic]);
    expect(ids(await searchListings({ q: run, max: 260 }, viewer))).toEqual([deep]);
    expect(ids(await searchListings({ q: run, method: "shipping" }, viewer))).toEqual([atomic]);
    expect(ids(await searchListings({ q: run, city: areas.kothrud!.cityId }, viewer))).toEqual([
      far,
    ]);
  });

  it("sorts by credits and by distance from the viewer's neighbourhood", async () => {
    const asc = ids(await searchListings({ q: run, sort: "credits_asc" }, viewer));
    expect(asc[0]).toBe(deep);
    const desc = ids(await searchListings({ q: run, sort: "credits_desc" }, viewer));
    expect(desc[0]).toBe(atomic);
    const nearest = await searchListings({ q: run, sort: "nearest" }, viewer);
    expect(nearest.items.at(-1)!.id).toBe(far); // Pune is furthest from Indiranagar
    expect(nearest.items[0]!.distanceKm).toBeLessThan(10);
    const within = ids(await searchListings({ q: run, distance: 25 }, viewer));
    expect(within).not.toContain(far);
  });

  it("paginates with an opaque cursor", async () => {
    const owner = await reader("Bulk Owner");
    const tag = `qx${Math.random().toString(36).slice(2, 10)}`; // unlike any other title
    for (let i = 0; i < 26; i++) await list(owner, { title: `Bulk ${tag} ${i}`, author: "Many" });
    const first = await searchListings({ q: tag, sort: "recent" }, null);
    expect(first.items).toHaveLength(24);
    const second = await searchListings({ q: tag, sort: "recent" }, null, first.nextCursor);
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...ids(first), ...ids(second)]).size).toBe(26);
  });

  it("suggests canonical books while typing", async () => {
    const s = await suggestBooks(`deep work ${run}`);
    expect(s.map((b) => b.title)).toContain(`Deep Work ${run}`);
    expect(s.find((b) => b.title === `Deep Work ${run}`)?.available).toBe(1);
  });
});

describe("wishlist matching", () => {
  const notes = (userId: string, type: "WISHLIST_MATCH" | "DIRECT_MATCH") =>
    db.notification.findMany({ where: { userId, type } });

  it("tells a reader when a book on their wishlist is listed — once", async () => {
    const wisher = await reader("Wisher");
    const owner = await reader("Lister", "kothrud");
    const title = `The Psychology of Money ${run}`;
    await addWish(wisher, { title, author: "" }); // nobody has listed it yet
    expect((await listWishlist(wisher.userId))[0]).toMatchObject({
      availableCount: 0,
      cheapest: null,
    });

    const { id } = await list(owner, {
      title: `psychology of money ${run}`,
      author: "Morgan Housel",
      areaId: areas.kothrud!.id,
    });
    const n1 = await notes(wisher.userId, "WISHLIST_MATCH");
    expect(n1).toHaveLength(1);
    expect(n1[0]).toMatchObject({ href: `/books/${id}` });
    expect(n1[0]!.body).toContain("Kothrud");
    expect(n1[0]!.body).not.toContain("Lister"); // no personal details before an accepted exchange

    await onListingAvailable(id); // re-running never duplicates
    await pauseListing(owner, id);
    await resumeListing(owner, id);
    expect(await notes(wisher.userId, "WISHLIST_MATCH")).toHaveLength(1);
    expect((await listWishlist(wisher.userId))[0]).toMatchObject({
      availableCount: 1,
      cheapest: { listingId: id },
    });
  });

  it("respects the author when the wish names one", async () => {
    const wisher = await reader("Picky");
    const owner = await reader("Other Author Owner");
    await addWish(wisher, { title: `Collected Poems ${run}`, author: "Agha Shahid Ali" });
    await list(owner, { title: `Collected Poems ${run}`, author: "Sylvia Plath" });
    expect(await notes(wisher.userId, "WISHLIST_MATCH")).toHaveLength(0);
    await list(owner, { title: `Collected Poems ${run}`, author: "Ali, Agha Shahid" });
    expect(await notes(wisher.userId, "WISHLIST_MATCH")).toHaveLength(1);
  });

  it("is idempotent and never notifies owners about their own books", async () => {
    const u = await reader("Self Lister");
    const a = await addWish(u, { title: `Malgudi Days ${run}`, author: "R. K. Narayan" });
    const b = await addWish(u, { title: `  malgudi   days ${run}`, author: "Narayan, R.K." });
    expect(b).toEqual({ id: a.id, created: false });
    await list(u, { title: `Malgudi Days ${run}`, author: "R K Narayan" });
    expect(await notes(u.userId, "WISHLIST_MATCH")).toHaveLength(0);
    await removeWish(u, a.id);
    expect(await listWishlist(u.userId)).toHaveLength(0);
  });
});

describe("direct matching", () => {
  it("finds mutual matches, stores them once, and respects dismissals and availability", async () => {
    const a = await reader("Aarav");
    const b = await reader("Bhavna", "koramangala");
    const atomic = await list(a, { title: `Atomic Habits ${run}dm`, author: "James Clear" });
    await addWish(a, { title: `Deep Work ${run}dm`, author: "Cal Newport" });
    await addWish(b, { title: `Atomic Habits ${run}dm`, author: "" });
    // No match yet: B hasn't listed Deep Work.
    expect(await listDirectMatches(a.userId)).toHaveLength(0);

    const deep = await list(b, {
      title: `Deep Work ${run}dm`,
      author: "Cal Newport",
      creditValue: 280,
    });
    const forA = await listDirectMatches(a.userId);
    expect(forA).toHaveLength(1);
    expect(forA[0]).toMatchObject({
      mine: { id: atomic.id },
      theirs: { id: deep.id },
      other: { firstName: "Bhavna" },
      valueDifference: -20,
    });
    expect((await listDirectMatches(b.userId))[0]).toMatchObject({
      mine: { id: deep.id },
      theirs: { id: atomic.id },
    });

    // Both notified exactly once, even if matching runs again.
    await onListingAvailable(atomic.id);
    await onListingAvailable(deep.id);
    for (const u of [a, b]) {
      const n = await db.notification.findMany({
        where: { userId: u.userId, type: "DIRECT_MATCH" },
      });
      expect(n).toHaveLength(1);
      expect(n[0]!.title).toBe("Looks like you’ve found a match!");
    }
    expect(
      await db.directMatch.count({
        where: { OR: [{ listingAId: atomic.id }, { listingBId: atomic.id }] },
      }),
    ).toBe(1);

    // Dismissing hides it for A only.
    await dismissDirectMatch(a.userId, forA[0]!.id);
    expect(await listDirectMatches(a.userId)).toHaveLength(0);
    expect(await listDirectMatches(b.userId)).toHaveLength(1);

    // Pausing a book makes the match invalid for both.
    await pauseListing(b, deep.id);
    expect(await listDirectMatches(b.userId)).toHaveLength(0);
  });

  it("drops a match when one side no longer wants the book", async () => {
    const a = await reader("Chetan");
    const b = await reader("Divya");
    await list(a, { title: `Sapiens ${run}`, author: "Yuval Noah Harari" });
    const wishA = await addWish(a, { title: `Ikigai ${run}`, author: "" });
    await addWish(b, { title: `Sapiens ${run}`, author: "" });
    await list(b, { title: `Ikigai ${run}`, author: "Hector Garcia" });
    expect(await listDirectMatches(a.userId)).toHaveLength(1);
    await removeWish(a, wishA.id);
    expect(await listDirectMatches(a.userId)).toHaveLength(0);
    expect(await listDirectMatches(b.userId)).toHaveLength(0);
  });
});
