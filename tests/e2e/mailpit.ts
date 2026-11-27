import { expect } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

type Summary = { ID: string; Subject: string; Created: string };

/** Waits for the newest email to `to` whose subject matches, and returns its first link. */
export async function linkFromEmail(to: string, subject: RegExp, after = 0): Promise<string> {
  let link = "";
  await expect
    .poll(
      async () => {
        const res = await fetch(
          `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
        );
        const { messages } = (await res.json()) as { messages: Summary[] };
        const match = messages
          .filter((m) => subject.test(m.Subject) && Date.parse(m.Created) >= after)
          .sort((a, b) => Date.parse(b.Created) - Date.parse(a.Created))[0];
        if (!match) return false;
        const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${match.ID}`)).json()) as {
          Text: string;
        };
        link = msg.Text.match(/https?:\/\/\S+/)?.[0] ?? "";
        return Boolean(link);
      },
      { timeout: 15_000, message: `email "${subject}" to ${to}` },
    )
    .toBe(true);
  return link;
}
