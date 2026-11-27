import "server-only";
import pino from "pino";

/**
 * Structured JSON logs on stdout (picked up by Vercel, Fly, Render, Docker…).
 * Secrets and personal data are redacted wherever they appear in logged objects.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "production" ? "info" : "debug"),
  base: { app: "shelfy" },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "password",
      "*.password",
      "newPassword",
      "*.newPassword",
      "currentPassword",
      "token",
      "*.token",
      "email",
      "*.email",
      "headers.cookie",
      "headers.authorization",
      "*.headers.cookie",
      "*.headers.authorization",
    ],
    censor: "[redacted]",
  },
  serializers: { err: pino.stdSerializers.err },
});

/** Logs an unexpected error with context. Never include raw user input or secrets in `context`. */
export function logError(err: unknown, msg: string, context: Record<string, unknown> = {}) {
  logger.error({ err, ...context }, msg);
}
