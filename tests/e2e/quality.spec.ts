import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { listBook, marker, newReader, wish } from "./helpers";

const WIDTHS = [360, 390, 768, 1024, 1440];

type Finding = { page: string; issue: string };

async function audit(page: Page, path: string, findings: Finding[]) {
  const consoleErrors: string[] = [];
  const onConsole = (m: import("@playwright/test").ConsoleMessage) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 160));
  };
  page.on("console", onConsole);
  // Load once (mobile first), then resize: layout is pure CSS, so this measures every width
  // without reloading. Axe runs at a phone and a desktop width.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(path, { waitUntil: "load" });
  await page.waitForTimeout(600); // streamed sections settle
  for (const w of [390, ...WIDTHS.filter((x) => x !== 390)]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(120);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    if (sw > w)
      findings.push({ page: path, issue: `horizontal overflow at ${w}px (${sw}px wide)` });
    if (w === 390 || w === 1440) {
      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      for (const v of axe.violations)
        findings.push({
          page: `${path} @${w}`,
          issue: `${v.id} (${v.impact}): ${v.nodes
            .map((n) => n.target.join(" "))
            .slice(0, 3)
            .join(" | ")}`,
        });
    }
  }
  page.off("console", onConsole);
  for (const e of new Set(consoleErrors)) findings.push({ page: path, issue: `console: ${e}` });
}

test("accessibility, responsive layout and console errors across the app", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== "desktop", "runs its own viewport matrix");
  test.setTimeout(600_000);
  const findings: Finding[] = [];
  const m = marker();

  // Set up a reader with a book, a wish and an exchange so every page has content.
  const owner = await newReader(browser, "Quality Owner");
  const reader = await newReader(browser, "Quality Reader");
  const bookUrl = await listBook(owner.page, {
    title: `Quality Check ${m}`,
    author: "Ada Auditor",
    category: "Fiction",
    neighbourhood: "Indiranagar",
    mrp: "199",
  });
  await wish(reader.page, `Unlisted Wish ${m}`);
  await reader.page.goto(bookUrl);
  await reader.page.getByRole("button", { name: "Request this book" }).click();
  await reader.page.getByRole("button", { name: /^Hold \d+ credits and request$/ }).click();
  await expect(reader.page).toHaveURL(/\/exchanges\//);
  const exchangeUrl = new URL(reader.page.url()).pathname;
  await owner.page.goto(exchangeUrl);
  await owner.page.getByRole("button", { name: "Accept request" }).click();
  await expect(owner.page.getByText("Coordinating")).toBeVisible();
  const handle =
    new URL((await reader.page.goto("/discover"), reader.page.url())).pathname &&
    (await owner.page.goto("/settings"),
    await owner.page.getByLabel("Profile address").inputValue());

  // Signed out
  const anon = await browser.newContext();
  const anonPage = await anon.newPage();
  for (const p of [
    "/",
    "/discover",
    `/discover?q=${m}`,
    "/how-it-works",
    "/about",
    "/guidelines",
    "/login",
    "/signup",
    "/forgot-password",
    new URL(bookUrl).pathname,
    `/u/${handle}`,
  ])
    await audit(anonPage, p, findings);
  await anon.close();

  // Signed in
  for (const p of [
    "/discover",
    "/books/new",
    "/wishlist",
    "/matches",
    "/exchanges",
    exchangeUrl,
    "/messages",
    "/notifications",
    "/wallet",
    "/settings",
  ])
    await audit(reader.page, p, findings);

  // Admin
  execFileSync("pnpm", ["admin:grant", owner.email], {
    env: {
      ...process.env,
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? "postgresql://shelfy:shelfy@localhost:5433/shelfy_test",
    },
    stdio: "pipe",
  });
  for (const p of ["/admin", "/admin/settings"]) await audit(owner.page, p, findings);

  if (findings.length)
    console.log("QUALITY FINDINGS\n" + findings.map((f) => `- ${f.page}: ${f.issue}`).join("\n"));
  expect(findings).toEqual([]);
  await owner.context.close();
  await reader.context.close();
});
