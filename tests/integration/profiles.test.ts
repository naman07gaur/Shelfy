import "../helpers/email-capture";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/infra/db";
import {
  completeOnboarding,
  createProfileForUser,
  loadPublicProfile,
  saveOnboardingLocation,
  updateProfile,
} from "@/server/services/profiles";
import { ServiceError } from "@/server/services/errors";
import { profileUpdateSchema } from "@/lib/validation/profile";

const run = Date.now().toString(36);
let n = 0;

async function makeUser(name: string) {
  const user = await db.user.create({
    data: { name, email: `p${n++}-${run}@example.test`, emailVerified: true },
  });
  const handle = await createProfileForUser(user.id, name);
  return { ...user, handle };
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

let bengaluru: { id: string; areas: { id: string }[] };
let mumbaiArea: { id: string };
let categories: { id: string }[];

beforeAll(async () => {
  bengaluru = await db.city.findFirstOrThrow({
    where: { slug: "bengaluru" },
    select: { id: true, areas: { select: { id: true }, take: 2 } },
  });
  mumbaiArea = await db.area.findFirstOrThrow({ where: { city: { slug: "mumbai" } } });
  categories = await db.bookCategory.findMany({ take: 3, orderBy: { sortOrder: "asc" } });
});

describe("handles", () => {
  it("gives two readers with the same name different, valid handles", async () => {
    const name = `Meera Kapoor ${run}`;
    const a = await makeUser(name);
    const b = await makeUser(name);
    expect(a.handle).not.toBe(b.handle);
    for (const h of [a.handle, b.handle]) expect(h).toMatch(/^[a-z0-9-]{3,30}$/);
  });

  it("is idempotent for a user who already has a profile", async () => {
    const u = await makeUser("Kabir Shah");
    expect(await createProfileForUser(u.id, "Kabir Shah")).toBe(u.handle);
  });

  it("rejects invalid handles at the database level too", async () => {
    const u = await makeUser("Check Constraint");
    await expect(
      db.userProfile.update({ where: { userId: u.id }, data: { handle: "Bad Handle!" } }),
    ).rejects.toThrow();
  });
});

describe("public profile DTO", () => {
  it("never exposes email, role, status or the full surname", async () => {
    const u = await makeUser("Ananya Rao Iyer");
    await db.user.update({ where: { id: u.id }, data: { role: "ADMIN" } });
    const profile = await loadPublicProfile(u.handle);
    expect(profile).not.toBeNull();
    const json = JSON.stringify(profile);
    expect(json).not.toContain(u.email);
    expect(json).not.toContain("ADMIN");
    expect(json).not.toContain("Iyer");
    expect(Object.keys(profile!)).not.toEqual(
      expect.arrayContaining(["email", "role", "status", "emailVerified"]),
    );
    expect(profile!.name).toBe("Ananya I.");
  });

  it("hides suspended readers", async () => {
    const u = await makeUser("Suspended Reader");
    await db.user.update({ where: { id: u.id }, data: { status: "SUSPENDED" } });
    expect(await loadPublicProfile(u.handle)).toBeNull();
  });
});

describe("profile updates", () => {
  const input = (overrides: Record<string, unknown>) =>
    profileUpdateSchema.parse({
      name: "Rohan Mehta",
      handle: `rohan-${run}`,
      bio: "Reads mostly sci-fi.",
      cityId: bengaluru.id,
      areaId: bengaluru.areas[0]!.id,
      genreIds: categories.map((c) => c.id),
      ...overrides,
    });

  it("saves name, handle, bio, location and genres together", async () => {
    const u = await makeUser("Rohan");
    const result = await updateProfile({ userId: u.id }, input({}));
    expect(result).toEqual({ previousHandle: u.handle, handle: `rohan-${run}` });
    const profile = await loadPublicProfile(`rohan-${run}`);
    expect(profile).toMatchObject({ name: "Rohan M.", bio: "Reads mostly sci-fi." });
    expect(profile!.genres).toHaveLength(3);
  });

  it("refuses a handle someone else has", async () => {
    const u = await makeUser("Another Rohan");
    expect(await codeOf(updateProfile({ userId: u.id }, input({})))).toBe("DUPLICATE");
  });

  it("refuses a neighbourhood from a different city", async () => {
    const u = await makeUser("Wrong Area");
    expect(
      await codeOf(
        updateProfile({ userId: u.id }, input({ handle: `wa-${run}`, areaId: mumbaiArea.id })),
      ),
    ).toBe("VALIDATION");
    expect(
      await codeOf(saveOnboardingLocation({ userId: u.id }, bengaluru.id, mumbaiArea.id)),
    ).toBe("VALIDATION");
  });

  it("refuses unknown genre ids and leaves existing data untouched", async () => {
    const u = await makeUser("Genre Tester");
    expect(
      await codeOf(
        updateProfile(
          { userId: u.id },
          input({ handle: `gt-${run}`, genreIds: ["not-a-category"] }),
        ),
      ),
    ).toBe("VALIDATION");
    const after = await db.userProfile.findUniqueOrThrow({ where: { userId: u.id } });
    expect(after.handle).toBe(u.handle); // the transaction rolled back
  });

  it("only ever changes the acting user's own profile", async () => {
    const owner = await makeUser("Owner");
    const other = await makeUser("Other");
    await updateProfile({ userId: owner.id }, input({ handle: `owner-${run}` }));
    const untouched = await db.userProfile.findUniqueOrThrow({ where: { userId: other.id } });
    expect(untouched.handle).toBe(other.handle);
  });
});

describe("onboarding", () => {
  it("keeps the first completion time", async () => {
    const u = await makeUser("Onboarder");
    await completeOnboarding({ userId: u.id });
    const first = (await db.userProfile.findUniqueOrThrow({ where: { userId: u.id } }))
      .onboardingCompletedAt;
    expect(first).toBeInstanceOf(Date);
    await completeOnboarding({ userId: u.id });
    const second = (await db.userProfile.findUniqueOrThrow({ where: { userId: u.id } }))
      .onboardingCompletedAt;
    expect(second?.getTime()).toBe(first?.getTime());
  });
});
