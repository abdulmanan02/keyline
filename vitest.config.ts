import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Email templates are .tsx; compile them the way Next does, without importing React.
  esbuild: { jsx: "automatic" },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["src/**/*.test.ts"], exclude: ["src/**/*.int.test.ts"] },
      },
      {
        // Needs PostgreSQL: docker compose up -d
        extends: true,
        test: {
          name: "integration",
          include: ["src/**/*.int.test.ts", "evals/**/*.int.test.ts"],
          globalSetup: ["./test/global-setup.ts"],
          // The usual five seconds is tight for a database on a busy machine.
          testTimeout: 20_000,
          hookTimeout: 20_000,
          // The files share one database, so run them one after another.
          fileParallelism: false,
          // Its own group, because the unit tests do run in parallel.
          sequence: { groupOrder: 1 },
        },
      },
    ],
    coverage: { provider: "v8", include: ["src/**/*.ts"] },
  },
});
