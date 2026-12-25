import { getWorkerDb } from "@/lib/db-worker";
import { jobHandlers } from "@/server/jobs/handlers";
import { runDueJobs } from "@/server/jobs/queue";

export function runJobs() {
  return runDueJobs(getWorkerDb(), jobHandlers);
}
