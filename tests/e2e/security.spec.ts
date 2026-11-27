import { expect, test } from "@playwright/test";
import { listBook, marker, newReader } from "./helpers";

const ORIGIN = "http://localhost:3100";
const CRON = "e2e-cron-secret-0123456789abcdef";

test.describe("security", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "HTTP-level checks run once");
  });

  test("security headers on every page", async ({ request }) => {
    for (const path of ["/", "/discover", "/login", "/api/health"]) {
      const res = await request.get(path);
      const h = res.headers();
      expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
      expect(h["content-security-policy"], path).toContain("object-src 'none'");
      expect(h["x-frame-options"], path).toBe("DENY");
      expect(h["x-content-type-options"], path).toBe("nosniff");
      expect(h["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
      expect(h["x-powered-by"], path).toBeUndefined();
    }
  });

  test("API routes refuse anonymous, cross-site and malformed requests", async ({ request }) => {
    const anon = await request.post("/api/uploads/listing-image", {
      headers: { origin: ORIGIN },
      multipart: { image: "x" },
    });
    expect(anon.status()).toBe(401);
    const avatar = await request.post("/api/uploads/avatar", {
      headers: { origin: ORIGIN },
      multipart: { avatar: "x" },
    });
    expect(avatar.status()).toBe(401);
    const crossSite = await request.post("/api/uploads/listing-image", {
      headers: { origin: "https://evil.example" },
      multipart: { image: "x" },
    });
    expect(crossSite.status()).toBe(403);
    const noOrigin = await request.post("/api/uploads/avatar", { multipart: { avatar: "x" } });
    expect(noOrigin.status()).toBe(403);
  });

  test("scheduled jobs need the cron secret", async ({ request }) => {
    for (const job of ["expire-exchanges", "auto-complete", "cleanup-uploads"]) {
      expect((await request.get(`/api/cron/${job}`)).status(), job).toBe(401);
      expect(
        (
          await request.get(`/api/cron/${job}`, { headers: { authorization: "Bearer wrong" } })
        ).status(),
        job,
      ).toBe(401);
      const ok = await request.get(`/api/cron/${job}`, {
        headers: { authorization: `Bearer ${CRON}` },
      });
      expect(ok.status(), job).toBe(200);
      expect((await ok.json()).ok).toBe(true);
    }
  });

  test("the image route only serves stored images", async ({ request }) => {
    for (const p of [
      "/media/..%2F..%2Fetc%2Fpasswd",
      "/media/avatars/x.svg",
      "/media/avatars/../../.env.webp",
      "/media/x",
    ])
      expect((await request.get(p)).status(), p).toBe(404);
  });

  test("private pages redirect signed-out visitors; admin is not advertised", async ({
    request,
  }) => {
    for (const p of [
      "/wallet",
      "/exchanges",
      "/settings",
      "/messages",
      "/notifications",
      "/books/new",
    ]) {
      const res = await request.get(p, { maxRedirects: 0 });
      expect(res.status(), p).toBe(307);
      expect(res.headers().location, p).toContain("/login?next=");
    }
    expect((await request.get("/admin", { maxRedirects: 0 })).status()).toBe(404);
  });

  test("sign-in is rate limited", async ({ request }) => {
    const ip = `10.250.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const statuses: number[] = [];
    for (let i = 0; i < 14; i++) {
      const res = await request.post("/api/auth/sign-in/email", {
        headers: { origin: ORIGIN, "x-forwarded-for": ip, "content-type": "application/json" },
        data: { email: `nobody-${i}@example.test`, password: "wrong-password-123" },
      });
      statuses.push(res.status());
    }
    expect(statuses).toContain(401);
    expect(statuses.at(-1)).toBe(429);
  });

  test("user content is always shown as text, never run as code", async ({ browser }) => {
    test.setTimeout(120_000);
    const m = marker();
    const evil = `<img src=x onerror="window.__pwned=1">${m}`;
    const owner = await newReader(browser, "Script Kiddie");
    let dialogs = 0;
    owner.page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    const url = await listBook(owner.page, {
      title: evil,
      author: "<script>window.__pwned=1</script>",
      category: "Fiction",
      neighbourhood: "Indiranagar",
    });
    await owner.page.goto(url);
    await expect(owner.page.getByRole("heading", { level: 1 })).toHaveText(evil);
    await owner.page.goto(`/discover?q=${m}`);
    await expect(owner.page.getByText(evil).first()).toBeVisible();
    expect(
      await owner.page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
    ).toBeUndefined();
    expect(dialogs).toBe(0);
    await owner.context.close();
  });
});
