import { defineConfig, devices } from "@playwright/test";

import { APP_URL, e2eEnv } from "./e2e/env";

// Needs PostgreSQL, Mailpit and storage: docker compose up -d
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // The journeys share one database and one mailbox.
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Desktop Chrome"], baseURL: APP_URL, trace: "retain-on-failure" },
  webServer: {
    // A production build, as deployed. Stop any dev server first.
    command: "pnpm build && pnpm start",
    url: `${APP_URL}/signin`,
    env: e2eEnv(),
    timeout: 300_000,
    reuseExistingServer: false,
  },
});
