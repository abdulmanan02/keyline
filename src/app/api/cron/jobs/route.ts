import { parseEnv } from "@/env";
import { hasCronSecret } from "@/lib/cron";
import { runJobs } from "@/server/jobs/run";

/** Picks up retries and anything that was not run straight after being enqueued. */
export async function GET(request: Request) {
  if (!hasCronSecret(request, parseEnv(process.env).CRON_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return Response.json(await runJobs());
}
