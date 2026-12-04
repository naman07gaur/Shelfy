import "server-only";
import { z } from "zod";

const boolString = z
  .enum(["true", "false", ""])
  .optional()
  .transform((v) => v === "true");

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().url().optional(),
    APP_URL: z.string().url().default("http://localhost:3000"),
    SHOW_DEMO_CONTENT: boolString,
    CONTACT_EMAIL: z.union([z.string().email(), z.literal("")]).optional(),

    /** Signs session cookies and tokens. `openssl rand -base64 32` */
    BETTER_AUTH_SECRET: optionalString.pipe(z.string().min(32).optional()),

    /** SMTP for verification and password-reset email (Mailpit locally; Resend/Postmark/SES in production). */
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_USER: optionalString,
    SMTP_PASSWORD: optionalString,
    SMTP_SECURE: boolString,
    EMAIL_FROM: z.string().default("Shelfy <hello@shelfy.local>"),

    /** Where uploaded images live: "local" disk (single server) or any S3-compatible store (S3, R2, ...). */
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    STORAGE_LOCAL_DIR: z.string().default("./storage"),
    /** Optional public base URL (CDN / R2 public bucket). Without it, images are served through /media. */
    STORAGE_PUBLIC_URL: optionalString.pipe(z.string().url().optional()),
    S3_BUCKET: optionalString,
    S3_REGION: z.string().default("auto"),
    S3_ENDPOINT: optionalString.pipe(z.string().url().optional()),
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,
    S3_FORCE_PATH_STYLE: boolString,

    /** Protects /api/cron/* (sent as "Authorization: Bearer <secret>"). Cron routes are disabled without it. */
    CRON_SECRET: optionalString.pipe(z.string().min(16).optional()),

    LOG_LEVEL: z.enum(["", "trace", "debug", "info", "warn", "error", "fatal"]).optional(),
    /** Turn off rate limits only in automated tests. Always on in production. */
    RATE_LIMIT_DISABLED: boolString,
  })
  .superRefine((v, ctx) => {
    if (v.STORAGE_DRIVER === "s3") {
      if (!v.S3_BUCKET)
        ctx.addIssue({
          code: "custom",
          path: ["S3_BUCKET"],
          message: "Required when STORAGE_DRIVER=s3",
        });
      // Keys are optional: without them the AWS SDK uses its default chain (e.g. an EC2
      // instance role). Setting only one of the pair is always a mistake.
      if (!v.S3_ACCESS_KEY_ID !== !v.S3_SECRET_ACCESS_KEY)
        ctx.addIssue({
          code: "custom",
          path: [v.S3_ACCESS_KEY_ID ? "S3_SECRET_ACCESS_KEY" : "S3_ACCESS_KEY_ID"],
          message: "Set both S3 keys, or neither to use the instance role",
        });
    }
    if (v.NODE_ENV !== "production") return;
    if (!v.BETTER_AUTH_SECRET)
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message: "Required in production",
      });
    if (!v.SMTP_HOST)
      ctx.addIssue({ code: "custom", path: ["SMTP_HOST"], message: "Required in production" });
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:", z.flattenError(parsed.error).fieldErrors);
  throw new Error("Invalid environment variables");
}

export const env = {
  ...parsed.data,
  RATE_LIMIT_DISABLED: parsed.data.RATE_LIMIT_DISABLED && parsed.data.NODE_ENV !== "production",
};

/** Throws a clear error when a feature that needs the database runs without one. */
export function requireDatabaseUrl(): string {
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  return env.DATABASE_URL;
}
