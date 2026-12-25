import { after } from "next/server";

import { getWorkerDb } from "@/lib/db-worker";
import { createJobHandlers } from "@/server/jobs/handlers";
import { runDueJobs } from "@/server/jobs/queue";

export function runJobs() {
  const db = getWorkerDb();
  return runDueJobs(db, createJobHandlers(db));
}

/** Run new work once the response has gone out. The cron route catches anything this misses. */
export function runJobsSoon() {
  after(async () => {
    try {
      await runJobs();
    } catch (error) {
      console.error("Job run failed", error);
    }
  });
}
