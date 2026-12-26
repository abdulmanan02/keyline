import { prisma } from "@/lib/db";
import { withLogging } from "@/lib/route";
import { checkHealth } from "@/server/health";

export const dynamic = "force-dynamic";

export const GET = withLogging("health", async () => {
  const { status, body } = await checkHealth(prisma);
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
});
