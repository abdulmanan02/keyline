import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile(".env");

// Separate from the tests: each run calls a real model and costs money. `pnpm eval`.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: {
    include: ["evals/**/*.eval.ts"],
    globalSetup: ["./test/global-setup.ts"],
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 120_000,
  },
});
