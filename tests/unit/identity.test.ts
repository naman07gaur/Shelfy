import { describe, expect, it } from "vitest";
import { handleBaseFromName, handleCandidates, isValidHandle } from "@/server/domain/handle";
import { safeNextPath } from "@/lib/safe-next";
import { initials, publicName } from "@/lib/format";
import { describeUserAgent } from "@/lib/user-agent";
import { handleSchema, profileUpdateSchema } from "@/lib/validation/profile";
import { signUpSchema } from "@/lib/validation/auth";

describe("handles", () => {
  it.each([
    ["Ananya R. Iyer", "ananya-r-iyer"],
    ["  José   Müller ", "jose-muller"],
    ["李小龙", "reader"],
    ["Al", "reader"],
    ["Admin", "reader"],
    ["A very long name that keeps going on and on", "a-very-long-name-that-ke"],
  ])("%s → %s", (name, handle) => {
    expect(handleBaseFromName(name)).toBe(handle);
  });

  it("generates valid fallbacks with random suffixes", () => {
    let i = 0;
    const c = handleCandidates("Asha Rao", () => `x${i++}ab`.slice(0, 4), 3);
    expect(c[0]).toBe("asha-rao");
    expect(c.slice(1).every((h) => /^asha-rao-[a-z0-9]{4}$/.test(h))).toBe(true);
  });

  it.each(["abc", "a-b-c", "reader-42"])("accepts %s", (h) => expect(isValidHandle(h)).toBe(true));
  it.each(["ab", "-abc", "abc-", "a--b", "ABC", "settings", "a".repeat(31), "a_b"])(
    "rejects %s",
    (h) => expect(isValidHandle(h)).toBe(false),
  );

  it("lower-cases input before validating", () => {
    expect(handleSchema.parse("  Rohan-M ")).toBe("rohan-m");
  });
});

describe("safeNextPath (open-redirect guard)", () => {
  it.each(["/settings", "/u/asha?tab=shelf"])("allows %s", (p) => expect(safeNextPath(p)).toBe(p));
  it.each([
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/api/auth/sign-out",
    "settings",
    42,
  ])("blocks %s", (p) => expect(safeNextPath(p)).toBeNull());
});

describe("public names", () => {
  it("reduces surnames to an initial", () => {
    expect(publicName("Ananya Rao Iyer")).toBe("Ananya I.");
    expect(publicName("Madhu")).toBe("Madhu");
    expect(initials("Ananya Rao Iyer")).toBe("AI");
    expect(initials("madhu")).toBe("M");
  });
});

describe("user agents", () => {
  it("describes common devices", () => {
    expect(
      describeUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iOS");
    expect(
      describeUserAgent(
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36",
      ),
    ).toBe("Chrome on Android");
    expect(describeUserAgent(null)).toBe("Unknown device");
  });
});

describe("input schemas", () => {
  it("strips control characters from bios and enforces the limit", () => {
    const base = { name: "Asha Rao", handle: "asha", cityId: "c1", areaId: "", genreIds: [] };
    expect(profileUpdateSchema.parse({ ...base, bio: " hi\u0000 there\n\n\n\nbye " }).bio).toBe(
      "hi there\n\nbye",
    );
    expect(profileUpdateSchema.safeParse({ ...base, bio: "x".repeat(281) }).success).toBe(false);
    expect(profileUpdateSchema.parse({ ...base, bio: "" }).areaId).toBeNull();
  });

  it("caps genres at 8", () => {
    const base = { name: "Asha Rao", handle: "asha", bio: "", cityId: "c1" };
    const ids = Array.from({ length: 9 }, (_, i) => `g${i}`);
    expect(profileUpdateSchema.safeParse({ ...base, genreIds: ids }).success).toBe(false);
  });

  it("has no way to send a role at sign-up", () => {
    const parsed = signUpSchema.parse({
      name: "Asha",
      email: "ASHA@Example.com ",
      password: "12345678",
      cityId: "c1",
      role: "ADMIN",
    });
    expect(parsed).not.toHaveProperty("role");
    expect(parsed.email).toBe("asha@example.com");
  });
});
