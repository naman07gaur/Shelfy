import { expect, test } from "@playwright/test";
import { listBook, marker, newReader, wish } from "./helpers";

test("wishlist a missing book → another reader lists it → notification; search; direct match", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== "desktop", "two-account flow runs once");
  test.setTimeout(150_000);
  const m = marker();
  const psychology = `The Psychology of Money ${m}`;
  const atomic = `Atomic Habits ${m}`;
  const deep = `Deep Work ${m}`;

  const a = await newReader(browser, "Ananya Rao");
  const b = await newReader(browser, "Bilal Khan");

  // A wants a book nobody has listed, owns Atomic Habits and wants Deep Work.
  await wish(a.page, psychology);
  await expect(a.page.getByText("Not on any shelf yet.").first()).toBeVisible();
  await listBook(a.page, {
    title: atomic,
    author: "James Clear",
    category: "Self-help",
    neighbourhood: "Indiranagar",
  });
  await wish(a.page, deep, "Cal Newport");

  // B wants Atomic Habits, then lists both books A wants.
  await wish(b.page, atomic);
  const psychologyUrl = await listBook(b.page, {
    title: `psychology of money ${m}`,
    author: "Morgan Housel",
    category: "Finance",
    neighbourhood: "Koramangala",
  });
  const deepUrl = await listBook(b.page, {
    title: deep,
    author: "Cal Newport",
    category: "Self-help",
    neighbourhood: "Koramangala",
  });

  // A sees the alerts.
  await a.page.goto("/discover");
  await expect(a.page.getByRole("link", { name: /Notifications, \d+ unread/ })).toBeVisible();
  await a.page.goto("/notifications");
  await expect(a.page.getByText("A book on your wishlist just arrived").first()).toBeVisible();
  await expect(a.page.getByText("Looks like you’ve found a match!").first()).toBeVisible();
  await a.page
    .getByRole("link", { name: /A book on your wishlist just arrived.*psychology of money/i })
    .click();
  await expect(a.page).toHaveURL(psychologyUrl);
  await expect(
    a.page.getByText("Koramangala, Bengaluru").filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(a.page.getByRole("button", { name: "On your wishlist" })).toBeVisible();

  // Search by partial title and by author.
  await a.page.goto(`/discover?q=${encodeURIComponent(`deep wor ${m}`)}`);
  await expect(a.page.getByRole("link", { name: new RegExp(deep) })).toBeVisible();
  await a.page.goto("/discover");
  await a.page.getByRole("combobox", { name: /Search by title/ }).fill(`newpo ${m}`);
  await expect(a.page).toHaveURL(/q=newpo/);
  await expect(a.page.getByRole("link", { name: new RegExp(deep) })).toBeVisible();

  // The book page shows the swap. B has two books A wants and wants A's one book,
  // so there are two valid swaps, listed for both readers.
  await a.page.goto(deepUrl);
  await expect(a.page.getByText("Looks like you’ve found a match!")).toBeVisible();
  await a.page.goto("/matches");
  await expect(a.page.getByRole("article")).toHaveCount(2);
  await b.page.goto("/matches");
  await expect(b.page.getByRole("article")).toHaveCount(2);

  // Dismissing hides a match for A only.
  await a.page.getByRole("button", { name: "Not interested" }).first().click();
  await expect(a.page.getByRole("article")).toHaveCount(1);
  await b.page.reload();
  await expect(b.page.getByRole("article")).toHaveCount(2);

  // A search with no results offers the wishlist.
  await a.page.goto(`/discover?q=${encodeURIComponent(`Tamas ${m}`)}`);
  await expect(a.page.getByText("No one has shelved that one yet.")).toBeVisible();
  await a.page.getByRole("button", { name: /to my wishlist/ }).click();
  await expect(a.page.getByRole("button", { name: /is on your wishlist/ })).toBeVisible();

  await a.context.close();
  await b.context.close();
});

test("discover filters and the mobile bottom nav", async ({ browser }, info) => {
  test.skip(info.project.name !== "mobile", "mobile layout check");
  test.setTimeout(120_000);
  const m = marker();
  const a = await newReader(browser, "Filter Owner", "Pune");
  await listBook(a.page, {
    title: `Clean Code ${m}`,
    author: "Robert Martin",
    category: "Programming",
    neighbourhood: "Kothrud",
    mrp: "900",
  });
  const v = await newReader(browser, "Filter Viewer", "Pune");
  const page = v.page;
  page.setDefaultTimeout(10_000);

  await page.goto(`/discover?q=${m}`);
  await expect(page.getByRole("link", { name: new RegExp(`Clean Code ${m}`) })).toBeVisible();
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Like New" }).click();
  await page.getByRole("button", { name: "Show books" }).click();
  await expect(page).toHaveURL(/condition=LIKE_NEW/);
  await expect(page.getByText("No one has shelved that one yet.")).toBeVisible();

  await page.getByRole("button", { name: /Filters/ }).click();
  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Programming" }).click();
  await page.getByRole("button", { name: "Show books" }).click();
  await expect(page.getByRole("link", { name: new RegExp(`Clean Code ${m}`) })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "App" });
  await expect(nav).toBeVisible();
  await nav.getByRole("link", { name: "Wishlist" }).click();
  await expect(page).toHaveURL(/\/wishlist/);
  await expect(
    page.getByText("Your next favourite read is waiting to be discovered."),
  ).toBeVisible();
  await a.context.close();
  await v.context.close();
});
