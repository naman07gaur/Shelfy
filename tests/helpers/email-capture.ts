import type { EmailAdapter, EmailMessage } from "@/server/infra/email";

/** Installs an in-memory email adapter. Must run before anything imports the email module. */
export const sent: EmailMessage[] = [];
const capture: EmailAdapter = {
  async send(message) {
    sent.push(message);
  },
};
(globalThis as unknown as { shelfyEmail?: EmailAdapter }).shelfyEmail = capture;

export function lastEmailTo(to: string) {
  return sent.filter((m) => m.to === to).at(-1);
}

export function linkIn(message: EmailMessage | undefined) {
  const match = message?.text.match(/https?:\/\/\S+/);
  if (!match) throw new Error("No link in email");
  return match[0];
}
