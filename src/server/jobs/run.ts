import { after } from "next/server";

import { parseEnv } from "@/env";
import { db as appDb } from "@/lib/db";
import { getWorkerDb } from "@/lib/db-worker";
import { logger } from "@/lib/logger";
import { createMailer } from "@/lib/mail/mailer";
import { createJobHandlers } from "@/server/jobs/handlers";
import { runDueJobs } from "@/server/jobs/queue";

export async function runJobs() {
  const env = parseEnv(process.env);
  const db = getWorkerDb();
  const handlers = createJobHandlers({
    db,
    asUser: (context, run) => appDb.$withRls(context, run),
    mailer: createMailer(env),
    appUrl: env.APP_URL,
  });

  // A job can queue more jobs (one email per recipient), so go round again until quiet.
  const total = { succeeded: 0, retried: 0, dead: 0 };
  for (let round = 0; round < 5; round++) {
    const summary = await runDueJobs(db, handlers);
    total.succeeded += summary.succeeded;
    total.retried += summary.retried;
    total.dead += summary.dead;
    if (summary.succeeded === 0) break;
  }
  return total;
}

/** Run new work once the response has gone out. The cron route catches anything this misses. */
export function runJobsSoon() {
  after(async () => {
    try {
      await runJobs();
    } catch (error) {
      logger.error({ err: error }, "job run failed");
    }
  });
}
