import type { PrismaClient } from "@prisma/client";

/** Can the application do its work? Says which part cannot, and nothing about why. */
export async function checkHealth(db: Pick<PrismaClient, "$queryRaw">) {
  const database = await db.$queryRaw`SELECT 1`.then(
    () => "ok" as const,
    () => "unreachable" as const,
  );
  return {
    status: database === "ok" ? 200 : 503,
    body: { status: database === "ok" ? "ok" : "unavailable", checks: { database } },
  };
}
