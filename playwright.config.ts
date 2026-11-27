import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a production build on :3100, using the shelfy_test
 * database and the Mailpit inbox from docker compose. Uses the installed Chrome.
 */
const PORT = 3100;
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://shelfy:shelfy@localhost:5433/shelfy_test";
const serverEnv = {
  DATABASE_URL: TEST_DATABASE_URL,
  APP_URL: `http://localhost:${PORT}`,
  STORAGE_LOCAL_DIR: "./storage-e2e",
  SHOW_DEMO_CONTENT: "false",
  CRON_SECRET: "e2e-cron-secret-0123456789abcdef",
};

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], channel: "chrome" } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
  ],
  webServer: {
    command: `pnpm exec prisma migrate deploy && pnpm exec tsx prisma/seed.ts && pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    env: serverEnv,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
  },
});
