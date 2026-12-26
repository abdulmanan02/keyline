import { parseEnv } from "@/env";
import { hasCronSecret } from "@/lib/cron";
import { getWorkerDb } from "@/lib/db-worker";
import { withLogging } from "@/lib/route";
import { CRON_BUDGET_MS, runJobs } from "@/server/jobs/run";
import { flagSlaBreaches } from "@/server/sla-breaches";

export const maxDuration = 60;

export const GET = withLogging("cron.sla", async (request: Request) => {
  if (!hasCronSecret(request, parseEnv(process.env).CRON_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const breached = await flagSlaBreaches(getWorkerDb());
  return Response.json({ breached, jobs: await runJobs(CRON_BUDGET_MS) });
});
