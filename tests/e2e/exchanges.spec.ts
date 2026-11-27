import { expect, test, type Page } from "@playwright/test";
import { listBook, marker, newReader, wish } from "./helpers";

async function openExchange(page: Page, tab: "requests" | "active", title: RegExp | string) {
  await page.goto(tab === "active" ? "/exchanges" : "/exchanges?tab=requests");
  await page
    .getByRole("link", { name: typeof title === "string" ? new RegExp(title) : title })
    .first()
    .click();
  await expect(page).toHaveURL(/\/exchanges\/[a-z0-9]+$/);
}

async function confirmHandover(page: Page) {
  await page.getByRole("button", { name: "Confirm handover" }).click();
  await page.getByRole("button", { name: "Yes, it’s done" }).click();
}

test("credit exchange: request (credits held) → accept → both confirm → credits move", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== "desktop", "two-account flow runs once");
  test.setTimeout(150_000);
  const m = marker();
  const title = `Train to Pakistan ${m}`;

  const owner = await newReader(browser, "Omar Sheikh");
  const reader = await newReader(browser, "Riya Joshi");
  // ₹299 in Very Good condition → 150 credits: exactly the welcome balance.
  const bookUrl = await listBook(owner.page, {
    title,
    author: "Khushwant Singh",
    category: "Fiction",
    neighbourhood: "Indiranagar",
    mrp: "299",
  });

  // Reader requests it.
  await reader.page.goto(bookUrl);
  await expect(reader.page.getByText("You have 150 credits to spend.")).toBeVisible();
  await reader.page.getByRole("button", { name: "Request this book" }).click();
  await reader.page
    .getByLabel("A note to the owner")
    .fill("Could meet near the metro on Saturday?");
  await reader.page.getByRole("button", { name: "Hold 150 credits and request" }).click();
  await expect(reader.page).toHaveURL(/\/exchanges\//);
  await expect(reader.page.getByText("150 credits are held for this request")).toBeVisible();
  await expect(reader.page.getByRole("link", { name: "Wallet: 0 credits" })).toBeVisible();

  // Book page now points the reader at their exchange.
  await reader.page.goto(bookUrl);
  await expect(reader.page.getByRole("link", { name: "View your exchange" })).toBeVisible();

  // Owner accepts.
  await owner.page.goto("/notifications");
  await expect(owner.page.getByText(`Riya would like ${title}`)).toBeVisible();
  await openExchange(owner.page, "requests", title);
  await expect(
    owner.page.getByText("Could meet near the metro on Saturday?").first(),
  ).toBeVisible();
  await owner.page.getByRole("button", { name: "Accept request" }).click();
  await expect(owner.page.getByText("Coordinating")).toBeVisible();
  await confirmHandover(owner.page);
  await expect(owner.page.getByText("You’ve confirmed. Waiting for Riya.")).toBeVisible();
  await expect(owner.page.getByRole("button", { name: "Cancel exchange" })).toHaveCount(0);

  // Reader confirms → complete.
  await openExchange(reader.page, "active", title);
  await expect(reader.page.getByText("Omar says the handover happened.")).toBeVisible();
  await confirmHandover(reader.page);
  await expect(reader.page.getByText("Completed", { exact: true })).toBeVisible();
  await expect(reader.page.getByText("Done. 150 credits moved from you to Omar.")).toBeVisible();

  // Wallets and the book reflect it.
  await owner.page.goto("/wallet");
  await expect(
    owner.page
      .getByRole("region", { name: "Available to spend" })
      .getByText("300", { exact: true }),
  ).toBeVisible();
  await expect(owner.page.getByText(`Book given: ${title}`)).toBeVisible();
  await reader.page.goto("/wallet");
  await expect(reader.page.getByText(`Book received: ${title}`)).toBeVisible();
  await reader.page.goto(bookUrl);
  await expect(reader.page.getByText("This book has found its next reader.")).toBeVisible();

  await owner.context.close();
  await reader.context.close();
});

test("direct swap from a match: propose → accept → both confirm, no credits", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== "mobile", "second two-account flow runs on the phone layout");
  test.setTimeout(150_000);
  const m = marker();
  const mine = `The White Tiger ${m}`;
  const theirs = `Gitanjali ${m}`;
  const a = await newReader(browser, "Aditi Rao", "Pune");
  const b = await newReader(browser, "Bharat Iyer", "Pune");

  await listBook(a.page, {
    title: mine,
    author: "Aravind Adiga",
    category: "Fiction",
    neighbourhood: "Kothrud",
  });
  await wish(a.page, theirs);
  await wish(b.page, mine);
  await listBook(b.page, {
    title: theirs,
    author: "Rabindranath Tagore",
    category: "Poetry",
    neighbourhood: "Kothrud",
  });

  await a.page.goto("/matches");
  await a.page.getByRole("button", { name: "Propose this swap" }).click();
  await expect(a.page).toHaveURL(/\/exchanges\//);
  await expect(a.page.getByText("Swap proposed", { exact: true })).toBeVisible();

  await openExchange(b.page, "requests", theirs);
  await expect(
    b.page.getByText("Aditi offers a straight swap. No credits involved."),
  ).toBeVisible();
  await b.page.getByRole("button", { name: "Accept swap" }).click();
  await expect(b.page.getByText("Coordinating")).toBeVisible();
  await confirmHandover(b.page);

  await openExchange(a.page, "active", mine);
  await confirmHandover(a.page);
  await expect(a.page.getByText("Done. Enjoy your new book.")).toBeVisible();

  // Nobody's credits changed.
  for (const p of [a.page, b.page]) {
    await p.goto("/wallet");
    await expect(
      p.getByRole("region", { name: "Available to spend" }).getByText("150", { exact: true }),
    ).toBeVisible();
  }
  await a.context.close();
  await b.context.close();
});
