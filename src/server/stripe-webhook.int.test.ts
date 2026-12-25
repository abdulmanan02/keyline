import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { handleStripeWebhook } from "./stripe-webhook";
import { disconnect, owner, worker } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";
import { buildSimulatedEvent, type SimulatedOutcome } from "../lib/payments/simulate";

const secret = "whsec_test_secret_value";
const INTENT = "pi_fixture_1";

const event = (outcome: SimulatedOutcome, amount = 10_000) =>
  buildSimulatedEvent(INTENT, amount, outcome, secret);
const deliver = ({ payload, signature }: ReturnType<typeof event>) =>
  handleStripeWebhook(payload, signature, { db: worker, secret });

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

  it("marks the invoice paid", async () => {
    await expect(deliver(event("succeeded"))).resolves.toMatchObject({ status: 200 });
    expect(await state()).toMatchObject({ payment: "SUCCEEDED", invoice: "PAID" });
  });

  it("treats a second delivery of the same event as a no-op", async () => {
    const same = event("succeeded");
    await expect(deliver(same)).resolves.toMatchObject({ body: { duplicate: false } });
    const paidAt = (await owner.invoice.findUniqueOrThrow({ where: { id: "invoice_1" } })).paidAt;

    await expect(deliver(same)).resolves.toMatchObject({ body: { duplicate: true } });
    expect(await owner.webhookEvent.count()).toBe(1);
    expect(await owner.auditLog.count({ where: { action: "payment.succeeded" } })).toBe(1);
    const invoice = await owner.invoice.findUniqueOrThrow({ where: { id: "invoice_1" } });
    expect(invoice.paidAt).toEqual(paidAt);
  });

  it("copes with the same event arriving twice at once", async () => {
    const same = event("succeeded");
    const results = await Promise.all([deliver(same), deliver(same)]);

    expect(results.map((r) => r.body.duplicate).sort()).toEqual([false, true]);
    expect(await owner.auditLog.count({ where: { action: "payment.succeeded" } })).toBe(1);
  });

  it("refuses a success for the wrong amount", async () => {
    await expect(deliver(event("succeeded", 1))).rejects.toThrow("does not match");
    expect(await state()).toMatchObject({ payment: "PENDING", invoice: "OPEN" });
  });
});
