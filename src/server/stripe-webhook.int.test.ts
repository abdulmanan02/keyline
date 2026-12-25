import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createJobHandlers } from "./jobs/handlers";
import { runDueJobs } from "./jobs/queue";
import { handleStripeWebhook } from "./stripe-webhook";
import { db, disconnect, owner, worker } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";
import { buildSimulatedEvent, type SimulatedOutcome } from "../lib/payments/simulate";

const secret = "whsec_test_secret_value";
const INTENT = "pi_fixture_1";

const event = (outcome: SimulatedOutcome, amount = 10_000) =>
  buildSimulatedEvent(INTENT, amount, outcome, secret);
const deliver = ({ payload, signature }: ReturnType<typeof event>) =>
  handleStripeWebhook(payload, signature, { db: worker, secret });
const handlers = createJobHandlers({
  db: worker,
  asUser: (context, run) => db.$withRls(context, run),
  mailer: { send: async () => {} },
  appUrl: "http://localhost:3000",
});
const work = (now = new Date()) => runDueJobs(worker, handlers, { now });

const state = async () => {
  const payment = await owner.payment.findUniqueOrThrow({
    where: { stripePaymentIntentId: INTENT },
    include: { invoice: true },
  });
  return { payment: payment.status, invoice: payment.invoice.status, error: payment.lastError };
};

beforeEach(() => loadFixtures(owner));
afterAll(disconnect);

describe("stripe webhook", () => {
  it("rejects a bad or missing signature without touching anything", async () => {
    const { payload } = event("succeeded");
    const forged = buildSimulatedEvent(INTENT, 10_000, "succeeded", "whsec_someone_else");

    await expect(deliver({ payload, signature: "t=1,v1=nope" })).resolves.toMatchObject({
      status: 400,
    });
    await expect(deliver(forged)).resolves.toMatchObject({ status: 400 });
    expect(await state()).toMatchObject({ payment: "PENDING", invoice: "OPEN" });
  });

  it("only records and queues while handling the request", async () => {
    await expect(deliver(event("succeeded"))).resolves.toMatchObject({ status: 200 });
    expect(await state()).toMatchObject({ payment: "PENDING", invoice: "OPEN" });
    expect(await owner.job.count({ where: { status: "PENDING" } })).toBe(1);
  });

  it("marks the invoice paid once the job runs", async () => {
    await deliver(event("succeeded"));
    await work();
    expect(await state()).toMatchObject({ payment: "SUCCEEDED", invoice: "PAID" });
  });

  it("treats a second delivery of the same event as a no-op", async () => {
    const same = event("succeeded");
    await expect(deliver(same)).resolves.toMatchObject({ body: { duplicate: false } });
    await work();
    const paidAt = (await owner.invoice.findUniqueOrThrow({ where: { id: "invoice_1" } })).paidAt;

    await expect(deliver(same)).resolves.toMatchObject({ body: { duplicate: true } });
    await work();
    expect(await owner.webhookEvent.count()).toBe(1);
    expect(await owner.job.count()).toBe(1);
    expect(await owner.auditLog.count({ where: { action: "payment.succeeded" } })).toBe(1);
    const invoice = await owner.invoice.findUniqueOrThrow({ where: { id: "invoice_1" } });
    expect(invoice.paidAt).toEqual(paidAt);
  });

  it("copes with the same event arriving twice at once", async () => {
    const same = event("succeeded");
    const results = await Promise.all([deliver(same), deliver(same)]);

    await work();
    expect(results.map((r) => r.body.duplicate).sort()).toEqual([false, true]);
    expect(await owner.auditLog.count({ where: { action: "payment.succeeded" } })).toBe(1);
  });

  it("refuses a success for the wrong amount", async () => {
    await deliver(event("succeeded", 1));
    await expect(work()).resolves.toMatchObject({ retried: 1 });
    const job = await owner.job.findFirstOrThrow();
    expect(job.lastError).toContain("does not match");
    expect(await state()).toMatchObject({ payment: "PENDING", invoice: "OPEN" });
  });

  it("records a declined card and keeps the invoice open", async () => {
    await deliver(event("declined"));
    await work();
    expect(await state()).toEqual({
      payment: "FAILED",
      invoice: "OPEN",
      error: "Your card was declined.",
    });
  });

  it("accepts a successful retry after a decline, on the same intent", async () => {
    await deliver(event("declined"));
    await work();
    await deliver(event("succeeded"));
    await work();
    expect(await state()).toEqual({ payment: "SUCCEEDED", invoice: "PAID", error: null });
  });

  it("ignores a failure notice that arrives after the success", async () => {
    await deliver(event("succeeded"));
    await work();
    await deliver(event("declined"));
    await work();
    expect(await state()).toEqual({ payment: "SUCCEEDED", invoice: "PAID", error: null });
    expect(await owner.auditLog.count({ where: { action: "payment.failed" } })).toBe(0);
  });

  it("retries an event that beats our own payment record", async () => {
    const payment = await owner.payment.delete({ where: { stripePaymentIntentId: INTENT } });
    await deliver(event("succeeded"));
    const first = new Date();
    await expect(work(first)).resolves.toMatchObject({ retried: 1 });

    await owner.payment.create({ data: payment });
    await expect(work(new Date(first.getTime() + 60_000))).resolves.toMatchObject({
      succeeded: 1,
    });
    expect(await state()).toMatchObject({ payment: "SUCCEEDED", invoice: "PAID" });
  });

  it("parks an event that can never succeed, for someone to look at", async () => {
    await deliver(event("succeeded", 1));
    let now = Date.now();
    for (let attempt = 0; attempt < 8; attempt++) {
      await work(new Date(now));
      now += 2 * 60 * 60 * 1000;
    }
    const job = await owner.job.findFirstOrThrow();
    expect(job).toMatchObject({ status: "DEAD", attempts: 8 });
    expect(await state()).toMatchObject({ payment: "PENDING", invoice: "OPEN" });
  });
});
