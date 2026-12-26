import type { Job, Prisma, PrismaClient } from "@prisma/client";
import * as Sentry from "@sentry/nextjs";

import { logger } from "@/lib/logger";

type Tx = Prisma.TransactionClient;

/** A running job older than this is assumed to have died with its process. */
export const STALE_AFTER_MS = 5 * 60 * 1000;

/** Enough for a burst of email, and over before a serverless function would be stopped. */
const BUDGET_MS = 25_000;

/** 30 seconds, doubling each attempt, at most an hour. */
export function backoffMs(attempts: number) {
  return Math.min(30_000 * 2 ** (attempts - 1), 60 * 60 * 1000);
}

type NewJob = { payload: Prisma.InputJsonObject; dedupeKey?: string };

/** Pass the transaction that creates the reason for the jobs, so they cannot be lost. */
export async function enqueueAll(tx: Tx, type: string, jobs: NewJob[]) {
  // Always the application's clock, which is what claimJobs compares against. Left to the column
  // default, a database running a second ahead would make new work look not yet due.
  const runAt = new Date();
  await tx.job.createMany({
    data: jobs.map(({ payload, dedupeKey }) => ({ type, payload, runAt, dedupeKey })),
    skipDuplicates: true,
  });
}

export function enqueue(
  tx: Tx,
  type: string,
  payload: Prisma.InputJsonObject,
  options: { dedupeKey?: string } = {},
) {
  return enqueueAll(tx, type, [{ payload, ...options }]);
}

/**
 * Take up to `limit` due jobs. SKIP LOCKED lets several runners work at once without ever claiming
 * the same row.
 */
export function claimJobs(db: PrismaClient, now: Date, limit: number) {
  const staleBefore = new Date(now.getTime() - STALE_AFTER_MS);
  return db.$queryRaw<Job[]>`
    UPDATE "Job" SET "status" = 'RUNNING', "attempts" = "attempts" + 1,
      "lockedAt" = ${now}, "updatedAt" = ${now}
    WHERE "id" IN (
      SELECT "id" FROM "Job"
      WHERE ("status" = 'PENDING' AND "runAt" <= ${now})
         OR ("status" = 'RUNNING' AND "lockedAt" < ${staleBefore})
      ORDER BY "runAt"
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    )
    RETURNING *`;
}

/** A handler may run more than once for the same job, so it must be safe to repeat. */
export type JobHandlers = Record<string, (payload: unknown) => Promise<void>>;

async function runJob(db: PrismaClient, handlers: JobHandlers, job: Job, clock: () => Date) {
  try {
    const handler = handlers[job.type];
    if (!handler) throw new Error(`No handler for job type ${job.type}`);
    await handler(job.payload);
    await db.job.update({
      where: { id: job.id },
      data: { status: "SUCCEEDED", lockedAt: null, lastError: null },
    });
    return "succeeded";
  } catch (error) {
    const exhausted = job.attempts >= job.maxAttempts;
    // Ids and counts only: a payload may hold what someone wrote.
    logger[exhausted ? "error" : "warn"](
      { err: error, jobId: job.id, type: job.type, attempts: job.attempts },
      exhausted ? "job gave up" : "job failed, will retry",
    );
    // Retries are expected now and then; giving up needs a person.
    if (exhausted) Sentry.captureException(error, { tags: { jobType: job.type } });
    await db.job.update({
      where: { id: job.id },
      data: {
        status: exhausted ? "DEAD" : "PENDING",
        runAt: new Date(clock().getTime() + backoffMs(job.attempts)),
        lockedAt: null,
        lastError: (error instanceof Error ? error.message : String(error)).slice(0, 1000),
      },
    });
    return exhausted ? "dead" : "retried";
  }
}

/**
 * Run what is due until nothing is left or the time is up, including jobs that these jobs queue.
 * Each is claimed just before it runs. Claimed as a batch, the ones waiting behind a slow job would
 * come to look abandoned, and another runner would run them too.
 */
export async function runDueJobs(
  db: PrismaClient,
  handlers: JobHandlers,
  { now, budgetMs = BUDGET_MS }: { now?: Date; budgetMs?: number } = {},
) {
  const summary = { succeeded: 0, retried: 0, dead: 0 };
  const clock = () => now ?? new Date();
  const stopAt = performance.now() + budgetMs;

  while (performance.now() < stopAt) {
    const [job] = await claimJobs(db, clock(), 1);
    if (!job) break;
    summary[await runJob(db, handlers, job, clock)]++;
  }
  return summary;
}
