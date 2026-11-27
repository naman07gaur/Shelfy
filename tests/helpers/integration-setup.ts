import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

/**
 * Brings the dedicated test database (never the dev one) up to the latest migrations
 * and loads reference data, once per `vitest run`. Non-destructive: tests create
 * uniquely-named users each run instead of wiping the database.
 */
export default function setup() {
  const url =
    process.env.TEST_DATABASE_URL ?? "postgresql://shelfy:shelfy@localhost:5433/shelfy_test";
  if (!/\/shelfy_test(\?|$)/.test(url))
    throw new Error(`Refusing to use non-test database: ${url}`);
  const env = { ...process.env, DATABASE_URL: url };
  execSync("pnpm exec prisma migrate deploy", { env, stdio: "pipe" });
  execSync("pnpm exec tsx prisma/seed.ts", { env, stdio: "pipe" });
  return () => rmSync("./storage-test", { recursive: true, force: true });
}
