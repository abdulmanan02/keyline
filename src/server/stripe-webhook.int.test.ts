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

  it("refuses a success for the wrong amount", async () => {
    await expect(deliver(event("succeeded", 1))).rejects.toThrow("does not match");
    expect(await state()).toMatchObject({ payment: "PENDING", invoice: "OPEN" });
  });
});
