import { expect, test } from "@playwright/test";
import { listBook, marker, newReader } from "./helpers";

test("chat and handover plan: messages arrive live, plan agreed → Ready, chat closes when done", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== "desktop", "two-account flow runs once");
  test.setTimeout(150_000);
  const m = marker();
  const title = `The Guide ${m}`;
  const owner = await newReader(browser, "Meera Pillai");
  const reader = await newReader(browser, "Sameer Khan");
  const bookUrl = await listBook(owner.page, {
    title,
    author: "R. K. Narayan",
    category: "Fiction",
    neighbourhood: "Koramangala",
    mrp: "299",
  });

  await reader.page.goto(bookUrl);
  await reader.page.getByRole("button", { name: "Request this book" }).click();
  await reader.page.getByRole("button", { name: "Hold 150 credits and request" }).click();
  await expect(reader.page).toHaveURL(/\/exchanges\//);
  const exchangeUrl = reader.page.url();
  // No chat before acceptance.
  await expect(reader.page.getByRole("region", { name: /Chat with/ })).toHaveCount(0);

  await owner.page.goto(exchangeUrl);
  await owner.page.getByRole("button", { name: "Accept request" }).click();
  const ownerChat = owner.page.getByRole("region", { name: "Chat with Sameer" });
  await expect(ownerChat.getByText("Meera accepted.")).toBeVisible();
  await ownerChat.getByLabel("Message Sameer").fill("Hi Sameer! Free on Saturday afternoon?");
  await ownerChat.getByLabel("Message Sameer").press("Enter");
  await expect(ownerChat.getByText("Hi Sameer! Free on Saturday afternoon?")).toBeVisible();

  // The reader sees the unread badge, then the message arrives on the open page without reloading.
  await reader.page.goto("/discover");
  await expect(reader.page.getByRole("link", { name: /Messages, \d+ unread/ })).toBeVisible();
  await reader.page.goto("/messages");
  await expect(reader.page.getByText("Hi Sameer! Free on Saturday afternoon?")).toBeVisible();
  await reader.page.goto(exchangeUrl);
  const readerChat = reader.page.getByRole("region", { name: "Chat with Meera" });
  await expect(readerChat.getByText("Hi Sameer! Free on Saturday afternoon?")).toBeVisible();
  await ownerChat.getByLabel("Message Sameer").fill("Or Sunday works too.");
  await ownerChat.getByRole("button", { name: "Send" }).click();
  await expect(readerChat.getByText("Or Sunday works too.")).toBeVisible({ timeout: 10_000 }); // via polling

  // Reader proposes the plan; owner agrees → Ready to exchange.
  await reader.page.getByRole("button", { name: "Suggest a plan" }).click();
  await reader.page.getByLabel("Public place").fill("Third Wave Coffee, Koramangala 5th Block");
  await reader.page.getByRole("button", { name: "Send plan" }).click();
  await expect(reader.page.getByText("Waiting for Meera to agree.")).toBeVisible();
  await expect(readerChat.getByText(/Sameer suggested meeting at Third Wave Coffee/)).toBeVisible();

  await owner.page.reload();
  const ownerPlan = owner.page.getByRole("region", { name: "Handover plan" });
  await expect(ownerPlan.getByText("Third Wave Coffee, Koramangala 5th Block")).toBeVisible();
  await owner.page.getByRole("button", { name: "Agree to this plan" }).click();
  await expect(owner.page.getByText("Ready to exchange", { exact: true })).toBeVisible();
  await expect(ownerPlan.getByText("Agreed", { exact: true })).toBeVisible();

  // Both confirm; chat closes but stays readable.
  for (const p of [owner.page, reader.page]) {
    await p.reload();
    await p.getByRole("button", { name: "Confirm handover" }).click();
    await p.getByRole("button", { name: "Yes, it’s done" }).click();
    await expect(p.getByText("Handover confirmed.")).toBeVisible(); // wait for the server to finish
  }
  await reader.page.reload();
  await expect(reader.page.getByText("Completed", { exact: true })).toBeVisible();
  await expect(
    reader.page.getByText("This conversation is closed. You can still read it."),
  ).toBeVisible();
  await expect(reader.page.getByText("Hi Sameer! Free on Saturday afternoon?")).toBeVisible();

  // Notifications cover the whole journey.
  await reader.page.goto("/notifications");
  for (const t of [
    /credits held for/,
    /was accepted/,
    /New message from Meera/,
    /exchange complete/,
  ])
    await expect(reader.page.getByText(t).first()).toBeVisible();

  await owner.context.close();
  await reader.context.close();
});
