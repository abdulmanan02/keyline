import { execSync } from "node:child_process";

import { PrismaClient } from "@prisma/client";

import { e2eEnv } from "./env";

/** A freshly seeded database for every run. */
export default async function setup() {
  const env = { ...process.env, ...e2eEnv() };
  const run = (command: string) => execSync(command, { env, stdio: "pipe" });

  run("pnpm db:deploy");
  const owner = new PrismaClient({ datasourceUrl: env.DIRECT_DATABASE_URL });
  await owner.$executeRaw`TRUNCATE "Organization", "User", "VerificationToken", "WebhookEvent", "Job", "RateLimit" CASCADE`;
  await owner.$disconnect();
  run("pnpm db:seed:demo");
  run("pnpm storage:setup");
}
