import { defineConfig, devices } from "@playwright/test";

// Smoke tests against a running deployment: BASE_URL=https://... pnpm e2e:smoke
const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error("Set BASE_URL to the deployment to test");

// Preview deployments are usually behind Vercel's login; this is its documented way past for tests.
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: "./e2e/smoke",
  retries: 1,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    extraHTTPHeaders: bypass ? { "x-vercel-protection-bypass": bypass } : {},
  },
});
