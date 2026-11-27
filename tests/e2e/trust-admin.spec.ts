import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { listBook, marker, newReader } from "./helpers";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://shelfy:shelfy@localhost:5433/shelfy_test";

async function adminDo(page: Page, button: string, reason: string) {
  await page.getByRole("button", { name: button }).first().click();
  await page.getByRole("dialog").getByLabel("Reason").fill(reason);
  await page.getByRole("dialog").getByRole("button", { name: button }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function confirmBoth(owner: Page, reader: Page, url: string) {
  for (const p of [owner, reader]) {
    await p.goto(url);
    await p.getByRole("button", { name: "Confirm handover" }).click();
    await p.getByRole("button", { name: "Yes, it’s done" }).click();
    await expect(p.getByText("Handover confirmed.")).toBeVisible();
  }
}

test("reviews, reports and the admin area", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "multi-account flow runs once");
  test.setTimeout(240_000);
  const m = marker();
  const owner = await newReader(browser, "Nikhil Rao");
  const reader = await newReader(browser, "Pooja Das");
  const boss = await newReader(browser, "Admin Anjali");

  // ── A completed exchange, then a review ─────────────────────────────────
  const book1 = await listBook(owner.page, {
    title: `The Palace of Illusions ${m}`,
    author: "Chitra Banerjee Divakaruni",
    category: "Fiction",
    neighbourhood: "Indiranagar",
    mrp: "199",
  });
  await reader.page.goto(book1);
  await reader.page.getByRole("button", { name: "Request this book" }).click();
  await reader.page.getByRole("button", { name: /^Hold \d+ credits and request$/ }).click();
  await expect(reader.page).toHaveURL(/\/exchanges\//);
  const ex1 = reader.page.url();
  await owner.page.goto(ex1);
  await owner.page.getByRole("button", { name: "Accept request" }).click();
  await expect(owner.page.getByText("Coordinating")).toBeVisible();
  await confirmBoth(owner.page, reader.page, ex1);

  await reader.page.goto(ex1);
  // Click the visible star (the label wrapping the "5 stars" radio).
  await reader.page
    .locator("label")
    .filter({ has: reader.page.getByRole("radio", { name: "5 stars" }) })
    .click();
  await expect(reader.page.getByRole("radio", { name: "5 stars" })).toBeChecked();
  await reader.page
    .getByLabel("A few words")
    .fill("Lovely copy, exactly as described. Easy meetup.");
  await reader.page.getByRole("button", { name: "Post review" }).click();
  await expect(reader.page.getByText(/Thanks! Your review helps/)).toBeVisible();
  await owner.page.goto("/notifications");
  await expect(owner.page.getByText("Pooja left you a review")).toBeVisible();
  await owner.page.getByRole("link", { name: /Pooja left you a review/ }).click();
  await expect(owner.page.getByText("Lovely copy, exactly as described.")).toBeVisible();
  await expect(owner.page.getByText("(1 review)")).toBeVisible();

  // ── A report ────────────────────────────────────────────────────────────
  const book2 = await listBook(owner.page, {
    title: `Suspicious Box Set ${m}`,
    author: "Unknown",
    category: "Others",
    neighbourhood: "Indiranagar",
    mrp: "99",
  });
  await reader.page.goto(book2);
  await reader.page.getByRole("button", { name: "Report listing" }).click();
  await reader.page.getByRole("dialog").getByText("Misleading or inaccurate").click();
  await reader.page
    .getByRole("dialog")
    .getByLabel("Details")
    .fill("Photos are of a different book");
  await reader.page.getByRole("button", { name: "Send report" }).click();
  await expect(reader.page.getByText("Thanks. Our team will take a look.")).toBeVisible();

  // ── Admin area: hidden from non-admins; granted only by the CLI ─────────
  // Signed-in non-admins get the not-found page (streamed, so the status is 200;
  // signed-out visitors get a true 404 from the proxy). No admin content renders.
  await boss.page.goto("/admin");
  await expect(
    boss.page.getByText("This page seems to have wandered off the shelf."),
  ).toBeVisible();
  await expect(boss.page.getByRole("heading", { name: "Overview" })).toHaveCount(0);
  const anon = await browser.newContext();
  expect((await (await anon.newPage()).goto("/admin/users"))?.status()).toBe(404);
  await anon.close();
  execFileSync("pnpm", ["admin:grant", boss.email], {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "pipe",
  });
  await boss.page.goto("/admin");
  await expect(boss.page.getByRole("heading", { name: "Overview" })).toBeVisible();

  await boss.page.goto("/admin/reports");
  const row = boss.page.getByRole("row", { name: new RegExp(`Suspicious Box Set ${m}`) });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Dismiss" }).click();
  await boss.page
    .getByRole("dialog")
    .getByLabel("Reason")
    .fill("Photos checked: they match the edition");
  await boss.page.getByRole("dialog").getByRole("button", { name: "Dismiss" }).click();
  await expect(row).toHaveCount(0);

  // ── A dispute resolved with a refund ────────────────────────────────────
  await reader.page.goto(book2);
  await reader.page.getByRole("button", { name: "Request this book" }).click();
  await reader.page.getByRole("button", { name: /^Hold \d+ credits and request$/ }).click();
  await expect(reader.page).toHaveURL(/\/exchanges\//);
  const ex2 = reader.page.url();
  await owner.page.goto(ex2);
  await owner.page.getByRole("button", { name: "Accept request" }).click();
  await expect(owner.page.getByText("Coordinating")).toBeVisible();
  await reader.page.goto(ex2);
  await reader.page.getByRole("button", { name: "Report a problem" }).click();
  await reader.page.getByLabel("What happened?").fill("Owner asked me to pay cash on top");
  await reader.page.getByRole("button", { name: "Send for review" }).click();
  await expect(reader.page.getByText("Under review", { exact: true })).toBeVisible();

  await boss.page.goto("/admin/exchanges");
  const dispute = boss.page.getByRole("row", { name: /Owner asked me to pay cash/ });
  await dispute.getByRole("button", { name: "Cancel & refund" }).click();
  await boss.page.getByRole("dialog").getByLabel("The book(s) should be").selectOption("HIDDEN");
  await boss.page
    .getByRole("dialog")
    .getByLabel("Reason")
    .fill("Asking for cash breaks the guidelines");
  await boss.page.getByRole("dialog").getByRole("button", { name: "Cancel & refund" }).click();
  await expect(dispute).toHaveCount(0);

  await reader.page.goto(ex2);
  await expect(
    reader.page.getByText(
      "Shelfy reviewed the problem and cancelled this exchange. Held credits were refunded.",
    ),
  ).toBeVisible();
  await reader.page.goto("/wallet");
  await expect(reader.page.getByText("50 returned")).toBeVisible();
  await expect(reader.page.getByRole("link", { name: "Wallet: 50 credits" })).toBeVisible();
  await expect(
    reader.page
      .getByRole("region", { name: "Available to spend" })
      .getByText("50", { exact: true }),
  ).toBeVisible();

  // ── Suspension signs the reader out; everything is in the audit log ─────
  await boss.page.goto("/admin/users?q=" + encodeURIComponent(owner.email));
  await boss.page.getByRole("link", { name: "Nikhil Rao" }).click();
  await adminDo(boss.page, "Suspend", "Repeated guideline breaches");
  await owner.page.goto("/settings");
  await expect(owner.page).toHaveURL(/\/login/);

  await boss.page.goto("/admin/audit");
  for (const a of ["user.suspend", "dispute.resolve", "report.dismissed", "user.grantAdmin"])
    await expect(boss.page.getByText(a, { exact: true }).first()).toBeVisible();

  for (const c of [owner, reader, boss]) await c.context.close();
});
