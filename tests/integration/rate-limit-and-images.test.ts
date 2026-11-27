import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { checkRateLimit } from "@/server/infra/rate-limit";
import { processAvatar } from "@/server/services/images";
import { AVATAR_RULES } from "@/config/security";

describe("rate limiter", () => {
  it("admits exactly `max` requests even when they arrive at once", async () => {
    const key = `test:${Date.now()}:${Math.random()}`;
    const results = await Promise.all(
      Array.from({ length: 20 }, () => checkRateLimit(key, { max: 5, windowSeconds: 60 })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(5);
    const blocked = results.find((r) => !r.ok);
    expect(blocked && !blocked.ok && blocked.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe("avatar processing", () => {
  it("re-encodes to a square WebP and strips EXIF/GPS", async () => {
    const withExif = await sharp({
      create: { width: 1200, height: 800, channels: 3, background: "#4f6b57" },
    })
      .withExif({ IFD0: { Make: "TestPhone" }, IFD3: { GPSLatitudeRef: "N" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const out = await processAvatar(withExif);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([AVATAR_RULES.size, AVATAR_RULES.size]);
    expect(meta.exif).toBeUndefined();
  });

  it("rejects files that aren't images, whatever they claim to be", async () => {
    await expect(processAvatar(Buffer.from("<svg onload=alert(1)>"))).rejects.toMatchObject({
      code: "VALIDATION",
    });
    const gif = await sharp({
      create: { width: 10, height: 10, channels: 3, background: "#000" },
    })
      .gif()
      .toBuffer();
    await expect(processAvatar(gif)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("rejects oversized uploads before decoding", async () => {
    await expect(processAvatar(Buffer.alloc(AVATAR_RULES.maxBytes + 1))).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });
});
