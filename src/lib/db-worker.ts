import { PrismaClient } from "@prisma/client";

import { parseEnv } from "@/env";

const globalForPrisma = globalThis as unknown as { workerDb?: PrismaClient };

/**
 * For webhooks and background jobs only. It can reach every organization's rows in the few tables it
 * is granted, so never use it to serve a user's request.
 */
export function getWorkerDb() {
  globalForPrisma.workerDb ??= new PrismaClient({
    datasourceUrl: parseEnv(process.env).WORKER_DATABASE_URL,
  });
  return globalForPrisma.workerDb;
}
