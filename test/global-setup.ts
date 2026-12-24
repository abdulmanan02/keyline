import { execSync } from "node:child_process";

import { testDatabaseUrls } from "./database-urls";

export default function setup() {
  const { appUrl, ownerUrl } = testDatabaseUrls();
  // Creates the test database if needed, applies migrations and sets the app role password.
  execSync("pnpm db:deploy", {
    env: { ...process.env, DATABASE_URL: appUrl, DIRECT_DATABASE_URL: ownerUrl },
    stdio: "pipe",
  });
}
