import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { linkFromEmail } from "./mailpit";

// Each test looks like a different client IP, so per-IP rate limits don't leak between runs.
test.beforeEach(async ({ context }) => {
  const ip = `10.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 254) + 1}`;
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
});

const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = "a good long password";

async function signUp(page: Page, name: string, email: string) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("City").selectOption({ label: "Bengaluru" });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible({
    timeout: 15_000,
  }); // first sign-up on a cold server can be slow;
}

async function logIn(page: Page, email: string, password = PASSWORD, { stay = false } = {}) {
  if (!stay) await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("sign up → verify email → onboarding → profile → edit profile", async ({ page }) => {
  const email = `e2e-${unique()}@example.test`;
  const started = Date.now() - 1000;

  await signUp(page, "Priya Nair", email);

  // Can't log in before confirming; a fresh link is sent instead.
  await logIn(page, email);
  await expect(page.getByText(/Confirm your email first/)).toBeVisible();

  await page.goto(await linkFromEmail(email, /confirm your email/i, started));
  await expect(page.getByRole("heading", { name: "You’re in." })).toBeVisible();
  await page.getByRole("link", { name: "Set up my shelf" }).click();

  // Onboarding: welcome → genres → neighbourhood → done
  await expect(page.getByRole("heading", { name: /Welcome to Shelfy, Priya/ })).toBeVisible();
  await page.getByRole("button", { name: "Let’s go" }).click();
  await page.getByRole("button", { name: "Fiction", exact: true }).click();
  await page.getByRole("button", { name: "Biography" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("City")).toHaveValue(/.+/); // pre-filled from sign-up
  await page.getByLabel("Neighbourhood").selectOption({ label: "Indiranagar" });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Your shelf is ready." })).toBeVisible();
  await page.getByRole("button", { name: "Discover books" }).click();
  await expect(page).toHaveURL(/\/discover/);
  await page.getByRole("button", { name: "Your account" }).click();
  await page.getByRole("menuitem", { name: "Your profile" }).click();

  // Public profile
  await expect(page).toHaveURL(/\/u\/priya-nair/);
  await expect(page.getByRole("heading", { level: 1, name: "Priya N." })).toBeVisible();
  await expect(
    page.getByText("Indiranagar, Bengaluru").filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("Fiction", { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(0); // never shown publicly

  // The header reflects finished onboarding without a reload.
  await page.getByRole("button", { name: "Your account" }).click();
  await expect(page.getByRole("menuitem", { name: "Your profile" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Finish setting up" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Edit profile + upload a photo
  await page.getByRole("link", { name: "Edit profile" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByLabel("About you").fill("Mostly Malayalam fiction and long biographies.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  const photo = await sharp({
    create: { width: 900, height: 600, channels: 3, background: "#c98f6b" },
  })
    .withExif({ IFD0: { Make: "TestPhone" } })
    .jpeg()
    .toBuffer();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("Photo updated")).toBeVisible();

  await page.getByRole("link", { name: "View your public profile" }).click();
  await expect(page.locator("p", { hasText: "Mostly Malayalam fiction" })).toBeVisible();
  const avatar = page.locator('img[src^="/media/avatars/"]').first();
  await expect(avatar).toBeVisible();
  const res = await page.request.get((await avatar.getAttribute("src"))!);
  expect(res.headers()["content-type"]).toBe("image/webp");
});

test("forgot password → reset → old password stops working", async ({ page, context }) => {
  const email = `e2e-reset-${unique()}@example.test`;
  const started = Date.now() - 1000;
  await signUp(page, "Arjun Das", email);
  await page.goto(await linkFromEmail(email, /confirm your email/i, started));
  await expect(page.getByRole("heading", { name: "You’re in." })).toBeVisible();
  await context.clearCookies();

  const resetStarted = Date.now() - 1000;
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/we’ve sent a link to reset/)).toBeVisible();

  await page.goto(await linkFromEmail(email, /reset your shelfy password/i, resetStarted));
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  await page.getByLabel("New password", { exact: true }).fill("an even better password");
  await page.getByLabel("Confirm new password").fill("an even better password");
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(page.getByText("Password updated.")).toBeVisible();

  await logIn(page, email, PASSWORD);
  await expect(page.getByText(/don’t match/)).toBeVisible();
  await logIn(page, email, "an even better password");
  await expect(page).toHaveURL(/\/onboarding/);
});

test("signed-out visitors are sent to log in, and come back after", async ({ page }) => {
  const email = `e2e-next-${unique()}@example.test`;
  const started = Date.now() - 1000;
  await signUp(page, "Kiran Rao", email);
  await page.goto(await linkFromEmail(email, /confirm your email/i, started));
  await page.getByRole("link", { name: "Set up my shelf" }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/discover/);

  // Log out from the account menu
  await page.getByRole("button", { name: "Your account" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings/);
  await logIn(page, email, PASSWORD, { stay: true });
  await expect(page).toHaveURL(/\/settings/);
});
