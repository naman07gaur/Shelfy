import { expect, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { linkFromEmail } from "./mailpit";

const r = () => Math.floor(Math.random() * 250) + 1;
export const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Letters only, so fuzzy search never confuses it with another run's marker. */
export const marker = () =>
  Array.from({ length: 8 }, () => "bcdfghjklmnpqrstvwxz"[Math.floor(Math.random() * 20)]).join("");

/** A fresh browser context that looks like its own client IP, signed in as a new verified reader. */
export async function newReader(browser: Browser, name: string, city = "Bengaluru") {
  const context = await browser.newContext();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${r()}.${r()}.${r()}` });
  const page = await context.newPage();
  const email = `e2e-${unique()}@example.test`;
  const started = Date.now() - 1000;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("a good long password");
  await page.getByLabel("City").selectOption({ label: city });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible({
    timeout: 15_000,
  }); // first sign-up on a cold server can be slow;
  await page.goto(await linkFromEmail(email, /confirm your email/i, started));
  await expect(page.getByRole("heading", { name: "You’re in." })).toBeVisible();
  return { page, context, email };
}

export const jpeg = (color: string) =>
  sharp({ create: { width: 600, height: 900, channels: 3, background: color } })
    .jpeg()
    .toBuffer();

/** Walks the six-step listing flow with one photo. Returns the new listing's URL. */
export async function listBook(
  page: Page,
  b: { title: string; author: string; category: string; neighbourhood: string; mrp?: string },
) {
  await page.goto("/books/new");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Add (photos|more)/ }).click();
  await (
    await chooser
  ).setFiles([{ name: "c.jpg", mimeType: "image/jpeg", buffer: await jpeg("#526b55") }]);
  await expect(page.getByRole("list", { name: "Photos" }).getByRole("img")).toHaveCount(1);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Title").fill(b.title);
  await page.getByLabel("Author").fill(b.author);
  await page.getByLabel("Category").selectOption({ label: b.category });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Very Good", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Printed price (MRP)").fill(b.mrp ?? "599");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Neighbourhood").selectOption({ label: b.neighbourhood });
  await page.getByRole("button", { name: "Put it on my shelf" }).click();
  await expect(page.getByRole("heading", { level: 1, name: b.title })).toBeVisible();
  return page.url();
}

export async function wish(page: Page, title: string, author = "") {
  await page.goto("/wishlist");
  await page.getByLabel("Title").fill(title);
  if (author) await page.getByLabel("Author").fill(author);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator("li p", { hasText: title }).first()).toBeVisible();
}
