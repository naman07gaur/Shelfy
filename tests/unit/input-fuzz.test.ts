import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { signUpSchema, logInSchema, resetPasswordSchema } from "@/lib/validation/auth";
import { profileUpdateSchema } from "@/lib/validation/profile";
import { listingInputSchema } from "@/lib/validation/listing";
import { parseSearchParams } from "@/lib/validation/search";
import { addWishSchema } from "@/lib/validation/wishlist";
import { requestExchangeSchema, cancelSchema } from "@/lib/validation/exchange";
import { messageSchema, meetupPlanSchema } from "@/lib/validation/messaging";
import { reportSchema, reviewSchema } from "@/lib/validation/trust";

/** Deterministic pseudo-random generator so failures can be replayed. */
function rng(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed / 2 ** 31);
}

const NASTY = [
  "",
  " ",
  "\u0000",
  "\u0007\u001b[31m",
  "\n\n\n\n\n",
  "<script>alert(1)</script>",
  "' OR 1=1 --",
  "${{7*7}}",
  "../../etc/passwd",
  "‮‭",
  "😀".repeat(500),
  "a".repeat(10_000),
  "null",
  "undefined",
  "NaN",
  "-1",
  "1e309",
  "﻿",
  "%00",
  "javascript:alert(1)",
];

function randomValue(r: () => number): unknown {
  const kind = Math.floor(r() * 9);
  if (kind === 0) return NASTY[Math.floor(r() * NASTY.length)];
  if (kind === 1) return Math.floor(r() * 2e9) - 1e9;
  if (kind === 2) return r() * 1e6;
  if (kind === 3) return r() > 0.5;
  if (kind === 4) return null;
  if (kind === 5) return [randomValue(r), randomValue(r)];
  if (kind === 6) return { nested: randomValue(r) };
  if (kind === 7) return undefined;
  return Array.from({ length: Math.floor(r() * 40) }, () =>
    String.fromCharCode(Math.floor(r() * 0x2fff)),
  ).join("");
}

const SCHEMAS: [string, z.ZodType, string[]][] = [
  ["signUp", signUpSchema, ["name", "email", "password", "cityId"]],
  ["logIn", logInSchema, ["email", "password"]],
  ["resetPassword", resetPasswordSchema, ["password", "confirm", "token"]],
  ["profile", profileUpdateSchema, ["name", "handle", "bio", "cityId", "areaId", "genreIds"]],
  [
    "listing",
    listingInputSchema,
    [
      "title",
      "author",
      "categoryId",
      "edition",
      "publicationYear",
      "condition",
      "mrpRupees",
      "creditValue",
      "description",
      "imageIds",
      "areaId",
      "allowsMeetup",
      "allowsShipping",
    ],
  ],
  ["wish", addWishSchema, ["bookId", "title", "author"]],
  ["request", requestExchangeSchema, ["listingId", "method", "note"]],
  ["cancel", cancelSchema, ["exchangeId", "reason"]],
  ["message", messageSchema, ["exchangeId", "body"]],
  [
    "meetup",
    meetupPlanSchema,
    ["exchangeId", "method", "publicPlace", "proposedTime", "shippingNote"],
  ],
  ["report", reportSchema, ["type", "targetId", "reason", "details"]],
  ["review", reviewSchema, ["exchangeId", "rating", "body"]],
];

/** No control characters survive (except newline in multi-line text). */
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/;
function noControlChars(v: unknown): boolean {
  if (typeof v === "string") return !CONTROL.test(v);
  if (Array.isArray(v)) return v.every(noControlChars);
  if (v && typeof v === "object") return Object.values(v).every(noControlChars);
  return true;
}

describe("input fuzzing", () => {
  it.each(SCHEMAS)(
    "%s never throws and never lets control characters through",
    (_name, schema, keys) => {
      const r = rng(7);
      for (let i = 0; i < 400; i++) {
        const input = Object.fromEntries(keys.map((k) => [k, randomValue(r)]));
        const result = schema.safeParse(input); // must not throw
        if (result.success) expect(noControlChars(result.data)).toBe(true);
      }
    },
  );

  it("search params degrade to 'no filter' instead of failing", () => {
    const r = rng(11);
    for (let i = 0; i < 400; i++) {
      const params = Object.fromEntries(
        [
          "q",
          "category",
          "condition",
          "min",
          "max",
          "city",
          "distance",
          "method",
          "within",
          "sort",
          "junk",
        ].map((k) => [k, String(randomValue(r))]),
      );
      expect(() => parseSearchParams(params)).not.toThrow();
      const f = parseSearchParams(params);
      if (f.q) expect(f.q.length).toBeLessThanOrEqual(120);
    }
  });

  it("free-text fields strip control characters but keep the words", () => {
    expect(messageSchema.parse({ exchangeId: "x", body: "hi\u0000 there\u0007" }).body).toBe(
      "hi there",
    );
    expect(listingInputSchema.safeParse({}).success).toBe(false);
  });
});
