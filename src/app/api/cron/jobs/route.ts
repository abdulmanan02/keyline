import { parseEnv } from "@/env";
import { hasCronSecret } from "@/lib/cron";
import { withLogging } from "@/lib/route";
import { CRON_BUDGET_MS, runJobs } from "@/server/jobs/run";

export const maxDuration = 60;

/** Picks up retries and anything that was not run straight after being enqueued. */
export const GET = withLogging("cron.jobs", async (request: Request) => {
  if (!hasCronSecret(request, parseEnv(process.env).CRON_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return Response.json(await runJobs(CRON_BUDGET_MS));
});
