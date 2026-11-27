import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { linkFromEmail } from "./mailpit";

test.beforeEach(async ({ context }) => {
  const r = () => Math.floor(Math.random() * 250) + 1;
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${r()}.${r()}.${r()}` });
});

const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function verifiedReader(page: Page, name: string) {
  const email = `e2e-list-${unique()}@example.test`;
  const started = Date.now() - 1000;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("a good long password");
  await page.getByLabel("City").selectOption({ label: "Pune" });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible({
    timeout: 15_000,
  }); // first sign-up on a cold server can be slow;
  await page.goto(await linkFromEmail(email, /confirm your email/i, started));
  await expect(page.getByRole("heading", { name: "You’re in." })).toBeVisible();
  return email;
}

/** Picks files through the real "Add photos" button (which only works once the page is interactive). */
async function addPhotos(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Add (photos|more)/ }).click();
  await (await chooser).setFiles(files);
}

const jpeg = (color: string) =>
  sharp({ create: { width: 800, height: 1200, channels: 3, background: color } })
    .jpeg()
    .toBuffer();

test("list a book with photos → details page → edit value → pause → remove", async ({ page }) => {
  await verifiedReader(page, "Neha Kulkarni");
  await page.goto("/books/new");

  // 1. Photos
  await addPhotos(page, [
    { name: "front.jpg", mimeType: "image/jpeg", buffer: await jpeg("#c98f6b") },
    { name: "back.jpg", mimeType: "image/jpeg", buffer: await jpeg("#526b55") },
  ]);
  await expect(page.getByRole("list", { name: "Photos" }).getByRole("img")).toHaveCount(2);
  await expect(page.getByText("Cover", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // 2. The book (validation first)
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Add the title.")).toBeVisible();
  await page.getByLabel("Title").fill("Deep Work");
  await page.getByLabel("Author").fill("Cal Newport");
  await page.getByLabel("Category").selectOption({ label: "Self-help" });
  await page.getByLabel("Year published").fill("2016");
  await page.getByRole("button", { name: "Continue" }).click();

  // 3. Condition
  await page.getByText("Very Good", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // 4. Price: below the floor is refused, then ₹599
  await page.getByLabel("Printed price (MRP)").fill("20");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("must be at least ₹50")).toBeVisible();
  await page.getByLabel("Printed price (MRP)").fill("599");
  await page.getByRole("button", { name: "Continue" }).click();

  // 5. Value: suggested 300, range 270–330
  const slider = page.getByRole("slider", { name: "Credit value" });
  await expect(slider).toHaveValue("300");
  await expect(slider).toHaveAttribute("min", "270");
  await expect(slider).toHaveAttribute("max", "330");
  await slider.fill("320");
  await expect(page.getByText("Use the suggested value")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // 6. Handover: neighbourhood + method, then publish
  await page.getByLabel("Neighbourhood").selectOption({ label: "Kothrud" });
  await page.getByLabel("Ship it").check();
  await page.getByLabel("A note for the next reader").fill("Underlined a few lines in chapter 2.");
  await page.getByRole("button", { name: "Put it on my shelf" }).click();

  // Details page
  await expect(page).toHaveURL(/\/books\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Deep Work" })).toBeVisible();
  await expect(page.getByText("320 credits").first()).toBeAttached();
  await expect(page.getByText("Kothrud, Pune")).toBeVisible();
  await expect(page.getByText("This is your listing.")).toBeVisible();
  await expect(page.locator("p", { hasText: "Underlined a few lines" })).toBeVisible();
  const img = page.locator('img[src*="/media/listings/"]').first();
  await expect(img).toBeVisible();
  const listingUrl = page.url();

  // Edit: changing the condition re-values it (₹599 × Good = 240)
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("list", { name: "Photos" }).getByRole("img")).toHaveCount(2);
  await page.getByRole("button", { name: "Remove photo 2" }).click();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Good", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("slider", { name: "Credit value" })).toHaveValue("240");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(listingUrl);
  await expect(page.getByText("240 credits").first()).toBeAttached();
  await expect(page.getByRole("button", { name: "Show photo 2" })).toHaveCount(0);

  // Shows on the owner's public profile
  await page.getByRole("link", { name: /Neha’s shelf/ }).click();
  await expect(page.getByRole("link", { name: /Deep Work/ })).toBeVisible();
  await page.goto(listingUrl);

  // Pause → hidden from others
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText(/Paused\. Only you can see/)).toBeVisible();
  const anon = await page.context().browser()!.newContext();
  const anonPage = await anon.newPage();
  const res = await anonPage.goto(listingUrl);
  await expect(anonPage.getByText("This page seems to have wandered off the shelf.")).toBeVisible();
  expect(res?.status()).toBeLessThan(500);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText(/Paused\. Only you can see/)).toHaveCount(0);
  await anonPage.goto(listingUrl);
  await expect(anonPage.getByRole("heading", { level: 1, name: "Deep Work" })).toBeVisible();
  await expect(anonPage.getByRole("link", { name: "Join Shelfy" }).last()).toBeVisible();
  await anon.close();

  // Remove
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Remove listing" }).click();
  await expect(page).toHaveURL(/\/u\/neha-kulkarni/);
  await expect(page.getByText("Your shelf is empty.")).toBeVisible();
});

test("an unfinished listing survives a reload as a draft", async ({ page }) => {
  await verifiedReader(page, "Draft Tester");
  await page.goto("/books/new");
  await addPhotos(page, [{ name: "a.jpg", mimeType: "image/jpeg", buffer: await jpeg("#6e3b36") }]);
  await expect(page.getByRole("list", { name: "Photos" }).getByRole("img")).toHaveCount(1);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Title").fill("Malgudi Days");
  await page.reload();
  await expect(page.getByText("We restored the listing you started earlier.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Photos" }).getByRole("img")).toHaveCount(1);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Malgudi Days");
});
