import { defineConfig } from "vitest/config";
import path from "node:path";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://shelfy:shelfy@localhost:5433/shelfy_test";

const resolve = {
  alias: {
    "@": path.resolve(import.meta.dirname, "src"),
    // `server-only` throws outside React Server Components; services are plain Node here.
    "server-only": path.resolve(import.meta.dirname, "tests/helpers/empty.ts"),
  },
};

export default defineConfig({
  resolve,
  test: {
    projects: [
      {
        resolve,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" },
      },
      {
        resolve,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/helpers/integration-setup.ts"],
          // One shared database: run files one after another.
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 60_000,
          env: {
            DATABASE_URL: TEST_DATABASE_URL,
            NODE_ENV: "test",
            APP_URL: "http://localhost:3000",
            SMTP_HOST: "",
            STORAGE_LOCAL_DIR: "./storage-test",
            BETTER_AUTH_SECRET: "integration-tests-secret-0123456789abcdef",
          },
        },
      },
    ],
  },
});
