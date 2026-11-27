import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/config/env";

export type EmailMessage = { to: string; subject: string; text: string; html: string };

export interface EmailAdapter {
  send(message: EmailMessage): Promise<void>;
}

/** SMTP: Mailpit locally, any SMTP provider in production. */
class SmtpEmail implements EmailAdapter {
  private transport: Transporter;
  constructor(host: string) {
    this.transport = nodemailer.createTransport({
      host,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? "" } : undefined,
    });
  }
  async send(message: EmailMessage) {
    await this.transport.sendMail({ from: env.EMAIL_FROM, ...message });
  }
}

/**
 * Development fallback when SMTP_HOST is unset: prints the email (including its link)
 * to the server log. env.ts refuses to start production without SMTP.
 */
class ConsoleEmail implements EmailAdapter {
  async send(message: EmailMessage) {
    console.info(`\n[email → ${message.to}] ${message.subject}\n${message.text}\n`);
  }
}

const globalForEmail = globalThis as unknown as { shelfyEmail?: EmailAdapter };

export const email: EmailAdapter =
  globalForEmail.shelfyEmail ?? (env.SMTP_HOST ? new SmtpEmail(env.SMTP_HOST) : new ConsoleEmail());

if (env.NODE_ENV !== "production") globalForEmail.shelfyEmail = email;
