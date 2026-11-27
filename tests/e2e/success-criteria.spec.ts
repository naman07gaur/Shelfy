import { expect, test, type Page } from "@playwright/test";
import { linkFromEmail } from "./mailpit";
import { jpeg, listBook, marker, newReader, unique, wish } from "./helpers";

/**
 * The brief's 17 V1 success criteria, walked in order by a brand-new reader (Asha)
 * against a production build with real persistence. Bharat is the other reader.
 */
async function confirmHandover(p: Page, url: string) {
  await p.goto(url);
  await p.getByRole("button", { name: "Confirm handover" }).click();
  await p.getByRole("button", { name: "Yes, it’s done" }).click();
  await expect(p.getByText("Handover confirmed.")).toBeVisible();
}

async function walletAvailable(p: Page) {
  await p.goto("/wallet");
  const text = await p
    .getByRole("region", { name: "Available to spend" })
    .locator("span.tabular")
    .first()
    .textContent();
  return Number(text?.replace(/\D/g, ""));
}

test("Shelfy V1 success criteria 1–17", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "the full journey runs once");
  test.setTimeout(300_000);
  const m = marker();
  const books = {
    ashaFirst: `The Inheritance of Loss ${m}`, // Asha lists, Bharat requests (credit)
    bharatNovel: `A Fine Balance ${m}`, // Bharat lists, Asha requests with earned credits
    ashaSwap: `Five Point Someone ${m}`, // direct swap pair
    bharatSwap: `The Room on the Roof ${m}`,
  };

  const bharat = await newReader(browser, "Bharat Menon");
  await listBook(bharat.page, {
    title: books.bharatNovel,
    author: "Rohinton Mistry",
    category: "Fiction",
    neighbourhood: "Koramangala",
    mrp: "499",
  });

  const ctx = await browser.newContext();
  await ctx.setExtraHTTPHeaders({
    "x-forwarded-for": `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  });
  const asha = await ctx.newPage();
  const email = `asha-${unique()}@example.test`;

  await test.step("1. Register", async () => {
    const started = Date.now() - 1000;
    await asha.goto("/signup");
    await asha.getByLabel("Your name").fill("Asha Varghese");
    await asha.getByLabel("Email").fill(email);
    await asha.getByLabel("Password", { exact: true }).fill("a good long password");
    await asha.getByLabel("City").selectOption({ label: "Bengaluru" });
    await asha.getByRole("button", { name: "Create account" }).click();
    await expect(asha.getByRole("heading", { name: "Check your inbox" })).toBeVisible({
      timeout: 15_000,
    });
    await asha.goto(await linkFromEmail(email, /confirm your email/i, started));
    await expect(asha.getByRole("heading", { name: "You’re in." })).toBeVisible();
  });

  await test.step("2. Complete onboarding", async () => {
    await asha.getByRole("link", { name: "Set up my shelf" }).click();
    await asha.getByRole("button", { name: "Let’s go" }).click();
    await asha.getByRole("button", { name: "Fiction", exact: true }).click();
    await asha.getByRole("button", { name: "Continue" }).click();
    await asha.getByLabel("Neighbourhood").selectOption({ label: "Indiranagar" });
    await asha.getByRole("button", { name: "Continue" }).click();
    await asha.getByRole("button", { name: "Discover books" }).click();
    await expect(asha).toHaveURL(/\/discover/);
  });

  await test.step("3. Browse available books", async () => {
    await expect(asha.getByRole("heading", { name: "Recently listed" })).toBeVisible();
    await expect(
      asha.getByRole("region", { name: "Recently listed" }).getByRole("link").first(),
    ).toBeVisible();
  });

  await test.step("4. Search for a particular title", async () => {
    await asha.getByRole("combobox", { name: /Search by title/ }).fill(`fine balanc ${m}`);
    // Results replace the rails once the debounced search updates the URL.
    await expect(asha).toHaveURL(/q=fine/);
    await expect(asha.getByRole("region", { name: /Results for/ })).toBeVisible();
    await expect(
      asha
        .getByRole("region", { name: /Results for/ })
        .getByRole("link", { name: new RegExp(books.bharatNovel) }),
    ).toBeVisible();
  });

  await test.step("5. Add a book to their wishlist", async () => {
    await asha
      .getByRole("region", { name: /Results for/ })
      .getByRole("link", { name: new RegExp(books.bharatNovel) })
      .click();
    await expect(asha.getByRole("heading", { level: 1, name: books.bharatNovel })).toBeVisible();
    await asha.getByRole("button", { name: "Add to wishlist" }).click();
    await expect(asha.getByRole("button", { name: "On your wishlist" })).toBeVisible();
  });

  let ashaBookUrl = "";
  await test.step("6–8. List a book, see the suggested valuation, publish", async () => {
    await asha.goto("/books/new");
    const chooser = asha.waitForEvent("filechooser");
    await asha.getByRole("button", { name: "Add photos" }).click();
    await (
      await chooser
    ).setFiles([{ name: "cover.jpg", mimeType: "image/jpeg", buffer: await jpeg("#6e3b36") }]);
    await expect(asha.getByRole("list", { name: "Photos" }).getByRole("img")).toHaveCount(1);
    await asha.getByRole("button", { name: "Continue" }).click();
    await asha.getByLabel("Title").fill(books.ashaFirst);
    await asha.getByLabel("Author").fill("Kiran Desai");
    await asha.getByLabel("Category").selectOption({ label: "Fiction" });
    await asha.getByRole("button", { name: "Continue" }).click();
    await asha.getByText("Very Good", { exact: true }).click();
    await asha.getByRole("button", { name: "Continue" }).click();
    await asha.getByLabel("Printed price (MRP)").fill("299");
    await asha.getByRole("button", { name: "Continue" }).click();
    // 7. Platform-suggested valuation with an allowed range.
    await expect(asha.getByRole("slider", { name: "Credit value" })).toHaveValue("150");
    await expect(
      asha.getByText("Suggested value based on the book’s original price and condition."),
    ).toBeVisible();
    await asha.getByRole("button", { name: "Continue" }).click();
    await asha.getByLabel("Neighbourhood").selectOption({ label: "Indiranagar" });
    await asha.getByRole("button", { name: "Put it on my shelf" }).click();
    await expect(asha.getByRole("heading", { level: 1, name: books.ashaFirst })).toBeVisible();
    ashaBookUrl = asha.url();
  });

  let creditExchange = "";
  await test.step("9. Receive an exchange request", async () => {
    await bharat.page.goto(ashaBookUrl);
    await bharat.page.getByRole("button", { name: "Request this book" }).click();
    await bharat.page.getByRole("button", { name: "Hold 150 credits and request" }).click();
    await expect(bharat.page).toHaveURL(/\/exchanges\//);
    creditExchange = new URL(bharat.page.url()).pathname;
    await asha.goto("/notifications");
    await expect(asha.getByText(`Bharat would like ${books.ashaFirst}`)).toBeVisible();
  });

  await test.step("10. Accept the request", async () => {
    await asha.goto(creditExchange);
    await asha.getByRole("button", { name: "Accept request" }).click();
    await expect(asha.getByText("Coordinating")).toBeVisible();
  });

  await test.step("11. Coordinate with the other user", async () => {
    await asha.getByLabel("Message Bharat").fill("Hi! Indiranagar metro, Saturday 5pm?");
    await asha.getByLabel("Message Bharat").press("Enter");
    await asha.getByRole("button", { name: "Suggest a plan" }).click();
    await asha.getByLabel("Public place").fill("Indiranagar metro station, exit B");
    await asha.getByRole("button", { name: "Send plan" }).click();
    await expect(asha.getByText("Plan sent.", { exact: true })).toBeVisible();
    await bharat.page.goto(creditExchange);
    await expect(bharat.page.getByText("Hi! Indiranagar metro, Saturday 5pm?")).toBeVisible();
    await bharat.page.getByRole("button", { name: "Agree to this plan" }).click();
    await expect(bharat.page.getByText("Ready to exchange", { exact: true })).toBeVisible();
  });

  const before = await walletAvailable(asha);
  await test.step("12. Complete a credit-based exchange", async () => {
    await confirmHandover(asha, creditExchange);
    await confirmHandover(bharat.page, creditExchange);
    await asha.goto(creditExchange);
    await expect(asha.getByText("Completed", { exact: true })).toBeVisible();
  });

  await test.step("13. Receive credits", async () => {
    expect(await walletAvailable(asha)).toBe(before + 150);
    await expect(asha.getByText(`Book given: ${books.ashaFirst}`)).toBeVisible();
  });

  await test.step("14. Request another book using credits", async () => {
    await asha.goto("/discover?q=" + encodeURIComponent(`fine balance ${m}`));
    await asha
      .getByRole("link", { name: new RegExp(books.bharatNovel) })
      .first()
      .click();
    await asha.getByRole("button", { name: "Request this book" }).click();
    await asha.getByRole("button", { name: /^Hold 250 credits and request$/ }).click();
    await expect(asha).toHaveURL(/\/exchanges\//);
    await expect(asha.getByText("250 credits are held for this request")).toBeVisible();
  });

  let swapUrl = "";
  await test.step("15. Find a direct book exchange match", async () => {
    await listBook(asha, {
      title: books.ashaSwap,
      author: "Chetan Bhagat",
      category: "Fiction",
      neighbourhood: "Indiranagar",
    });
    await wish(asha, books.bharatSwap);
    await wish(bharat.page, books.ashaSwap);
    await listBook(bharat.page, {
      title: books.bharatSwap,
      author: "Ruskin Bond",
      category: "Fiction",
      neighbourhood: "Koramangala",
    });
    await asha.goto("/notifications");
    await expect(asha.getByText("Looks like you’ve found a match!").first()).toBeVisible();
    await asha.goto("/matches");
    const card = asha.getByRole("article").filter({ hasText: books.bharatSwap });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Propose this swap" }).click();
    await expect(asha).toHaveURL(/\/exchanges\//);
    swapUrl = new URL(asha.url()).pathname;
  });

  await test.step("16. Complete a direct exchange", async () => {
    await bharat.page.goto(swapUrl);
    await bharat.page.getByRole("button", { name: "Accept swap" }).click();
    await expect(bharat.page.getByText("Coordinating")).toBeVisible();
    await confirmHandover(bharat.page, swapUrl);
    await confirmHandover(asha, swapUrl);
    await asha.goto(swapUrl);
    await expect(asha.getByText("Done. Enjoy your new book.")).toBeVisible();
  });

  await test.step("17. Rate and review another user", async () => {
    await asha.goto(creditExchange);
    await asha
      .locator("label")
      .filter({ has: asha.getByRole("radio", { name: "5 stars" }) })
      .click();
    await asha.getByLabel("A few words").fill("Friendly, on time, and the book was perfect.");
    await asha.getByRole("button", { name: "Post review" }).click();
    await expect(asha.getByText(/Thanks! Your review helps/)).toBeVisible();
    await bharat.page.goto("/notifications");
    await expect(bharat.page.getByText("Asha left you a review")).toBeVisible();
  });

  await ctx.close();
  await bharat.context.close();
});
