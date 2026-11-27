import { SITE } from "@/lib/site";
import type { EmailMessage } from "./index";

/**
 * Transactional email copy. Plain, warm, and short. Every email works as plain text;
 * the HTML version is a lightly styled copy of the same words.
 */

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function layout(paragraphs: string[], action?: { label: string; url: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join("");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:#4F6B57;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;display:inline-block;font-weight:600">${escapeHtml(action.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#62625a">If the button doesn't work, paste this link into your browser:<br>${escapeHtml(action.url)}</p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#F8F7F3;padding:32px 16px;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#22221F;font-size:15px;line-height:1.55">
<div style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #E6E3DA;border-radius:12px;padding:32px">
<p style="margin:0 0 24px;font-family:Georgia,serif;font-size:22px">${SITE.name}</p>${body}${button}
<p style="margin:24px 0 0;font-size:13px;color:#62625a">— The ${SITE.name} team</p></div></body></html>`;
}

function text(paragraphs: string[], action?: { label: string; url: string }) {
  return [
    ...paragraphs,
    ...(action ? [`${action.label}: ${action.url}`] : []),
    `— The ${SITE.name} team`,
  ].join("\n\n");
}

function message(
  to: string,
  subject: string,
  paragraphs: string[],
  action?: { label: string; url: string },
): EmailMessage {
  return { to, subject, text: text(paragraphs, action), html: layout(paragraphs, action) };
}

export function verifyEmailMessage(to: string, name: string, url: string) {
  return message(
    to,
    "Confirm your email for Shelfy",
    [
      `Hi ${name},`,
      "Welcome to Shelfy. Confirm your email so you can start sharing and requesting books. This link works for 24 hours.",
    ],
    { label: "Confirm my email", url },
  );
}

export function resetPasswordMessage(to: string, name: string, url: string) {
  return message(
    to,
    "Reset your Shelfy password",
    [
      `Hi ${name},`,
      "Someone asked to reset the password for your Shelfy account. If it was you, use the link below within the next hour.",
      "If it wasn't you, you can ignore this email. Your password won't change.",
    ],
    { label: "Choose a new password", url },
  );
}

export function existingAccountMessage(
  to: string,
  name: string,
  loginUrl: string,
  resetUrl: string,
) {
  return message(to, "You already have a Shelfy account", [
    `Hi ${name},`,
    "Someone just tried to create a Shelfy account with this email address. You already have one, so nothing was changed.",
    `If that was you, log in at ${loginUrl}. Forgotten your password? Reset it at ${resetUrl}.`,
    "If it wasn't you, you can ignore this email.",
  ]);
}

export function passwordChangedMessage(to: string, name: string, resetUrl: string) {
  return message(to, "Your Shelfy password was changed", [
    `Hi ${name},`,
    "The password for your Shelfy account was just changed, and other devices were signed out.",
    `If this wasn't you, reset your password now at ${resetUrl} and contact us.`,
  ]);
}
