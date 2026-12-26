import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { backoffMs, claimJobs, enqueue, runDueJobs, STALE_AFTER_MS } from "./queue";
import { asActor, disconnect, fixtureActors, owner, worker } from "../../../test/clients";
import { loadFixtures } from "../../../test/fixtures";

const start = new Date("2030-01-01T00:00:00Z");
const later = (ms: number) => new Date(start.getTime() + ms);
const add = (type: string, options: { dedupeKey?: string; maxAttempts?: number } = {}) =>
  owner.job.create({ data: { type, payload: {}, runAt: start, ...options } });

beforeEach(() => loadFixtures(owner));
afterAll(disconnect);

describe("backoffMs", () => {
  it("doubles and then stops growing", () => {
    expect([1, 2, 3].map(backoffMs)).toEqual([30_000, 60_000, 120_000]);
    expect(backoffMs(20)).toBe(3_600_000);
  });
});

describe("job queue", () => {
  it("runs a due job once", async () => {
    await add("ok");
    const handler = vi.fn().mockResolvedValue(undefined);

    await expect(runDueJobs(worker, { ok: handler }, { now: start })).resolves.toMatchObject({
      succeeded: 1,
    });
    await runDueJobs(worker, { ok: handler }, { now: later(1000) });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("retries with backoff and gives up after the last attempt", async () => {
    const { id } = await add("fails", { maxAttempts: 2 });
    const handlers = { fails: () => Promise.reject(new Error("no luck")) };

    await expect(runDueJobs(worker, handlers, { now: start })).resolves.toMatchObject({
      retried: 1,
    });
    const waiting = await owner.job.findUniqueOrThrow({ where: { id } });
    expect(waiting).toMatchObject({ status: "PENDING", attempts: 1, lastError: "no luck" });
    expect(waiting.runAt).toEqual(later(30_000));

    // Not due yet.
    await expect(runDueJobs(worker, handlers, { now: later(1000) })).resolves.toEqual({
      succeeded: 0,
      retried: 0,
      dead: 0,
    });
    await expect(runDueJobs(worker, handlers, { now: later(30_000) })).resolves.toMatchObject({
      dead: 1,
    });
    expect((await owner.job.findUniqueOrThrow({ where: { id } })).status).toBe("DEAD");
  });

  it("never hands the same job to two runners", async () => {
    for (let i = 0; i < 6; i++) await add("ok");
    const [first, second] = await Promise.all([
      claimJobs(worker, start, 6),
      claimJobs(worker, start, 6),
    ]);

    const ids = [...first, ...second].map((job) => job.id);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
  });

  it("locks a job only when it is about to run it", async () => {
    for (let i = 0; i < 3; i++) await add("slow");
    const running: number[] = [];
    const slow = async () => {
      running.push(await owner.job.count({ where: { status: "RUNNING" } }));
    };

    await runDueJobs(worker, { slow }, { now: start });
    expect(running).toEqual([1, 1, 1]);
  });

  it("gets to work that is waiting behind many failures", async () => {
    await owner.job.createMany({
      data: Array.from({ length: 30 }, () => ({ type: "fails", payload: {}, runAt: start })),
    });
    await owner.job.create({ data: { type: "ok", payload: {}, runAt: later(1) } });
    const ok = vi.fn().mockResolvedValue(undefined);
    const fails = () => Promise.reject(new Error("no luck"));

    await expect(runDueJobs(worker, { ok, fails }, { now: later(1) })).resolves.toEqual({
      succeeded: 1,
      retried: 30,
      dead: 0,
    });
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it("takes back a job whose runner disappeared", async () => {
    await add("ok");
    await claimJobs(worker, start, 1);

    expect(await claimJobs(worker, later(1000), 1)).toHaveLength(0);
    expect(await claimJobs(worker, later(STALE_AFTER_MS + 1), 1)).toHaveLength(1);
  });

  it("dates new work by the application clock, not the database's", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(start);
    try {
      await asActor(fixtureActors.tenant, (tx) => enqueue(tx, "ok", {}));
    } finally {
      vi.useRealTimers();
    }
    expect((await owner.job.findFirstOrThrow()).runAt).toEqual(start);
  });

  it("lets the app enqueue, once per dedupe key, but not read the queue", async () => {
    const { tenant } = fixtureActors;
    for (let i = 0; i < 2; i++) {
      await asActor(tenant, (tx) => enqueue(tx, "ok", {}, { dedupeKey: "same" }));
    }
    expect(await owner.job.count()).toBe(1);
    await expect(asActor(tenant, (tx) => tx.job.findMany())).rejects.toThrow("permission denied");
  });
});
