import { after } from "next/server";

import { parseEnv } from "@/env";
import { db as appDb } from "@/lib/db";
import { getWorkerDb } from "@/lib/db-worker";
import { logger } from "@/lib/logger";
import { createMailer } from "@/lib/mail/mailer";
import { report } from "@/lib/sentry";
import { createJobHandlers } from "@/server/jobs/handlers";
import { runDueJobs } from "@/server/jobs/queue";

/** For the cron routes, which may run for 60 seconds. */
export const CRON_BUDGET_MS = 50_000;

export function runJobs(budgetMs?: number) {
  const env = parseEnv(process.env);
  const db = getWorkerDb();
  const handlers = createJobHandlers({
    db,
    asUser: (context, run) => appDb.$withRls(context, run),
    mailer: createMailer(env),
    appUrl: env.APP_URL,
  });
  return runDueJobs(db, handlers, { budgetMs });
}

/** Run new work once the response has gone out. The cron route catches anything this misses. */
export function runJobsSoon() {
  after(async () => {
    try {
      await runJobs();
    } catch (error) {
      logger.error({ err: error }, "job run failed");
      await report(error, { route: "jobs" });
    }
  });
}
