import { expect, test } from "@playwright/test";
import { newReader } from "./helpers";

test("confirming your email adds welcome credits to a real wallet", async ({ browser }) => {
  const { page, context } = await newReader(browser, "Wallet Reader");

  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "Your credits" })).toBeVisible();
  const balance = page.getByRole("region", { name: "Available to spend" });
  await expect(balance.getByText("150", { exact: true })).toBeVisible();
  await expect(page.getByText("Welcome credits").first()).toBeVisible();
  await expect(page.getByText("+150").first()).toBeVisible();

  // Header chip on wider screens; account menu everywhere.
  if ((page.viewportSize()?.width ?? 0) > 400) {
    await expect(page.getByRole("link", { name: "Wallet: 150 credits" })).toBeVisible();
  }

  // Packages are shown but clearly not purchasable.
  await expect(page.getByText("Coming soon")).toBeVisible();
  await expect(page.getByRole("button", { name: /buy/i })).toHaveCount(0);

  // The grant also arrived as a notification (once).
  await page.goto("/notifications");
  await expect(page.getByText("150 welcome credits are in your wallet")).toHaveCount(1);

  // Reloading the wallet never grants twice.
  await page.goto("/wallet");
  await expect(page.getByText("Welcome credits")).toHaveCount(1);
  await context.close();
});
