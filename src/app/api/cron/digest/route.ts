import { parseEnv } from "@/env";
import { hasCronSecret } from "@/lib/cron";
import { getWorkerDb } from "@/lib/db-worker";
import { withLogging } from "@/lib/route";
import { queueDailyDigests } from "@/server/digest";
import { CRON_BUDGET_MS, runJobs } from "@/server/jobs/run";

export const maxDuration = 60;

export const GET = withLogging("cron.digest", async (request: Request) => {
  if (!hasCronSecret(request, parseEnv(process.env).CRON_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const queued = await queueDailyDigests(getWorkerDb());
  return Response.json({ queued, jobs: await runJobs(CRON_BUDGET_MS) });
});
