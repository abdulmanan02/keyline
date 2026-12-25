import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";

import { createPaymentGateway, createStripeGateway } from "./gateway";
import type { Env } from "../../env";

const env = { APP_URL: "http://localhost:3000" } as Env;

describe("createPaymentGateway", () => {
  it("simulates payments only when developing locally without a key", () => {
    expect(createPaymentGateway(env).mode).toBe("simulated");
    expect(() => createPaymentGateway({ ...env, APP_URL: "https://keyline.example" })).toThrow(
      "not configured",
    );
  });

  it("uses Stripe when a test key is set", () => {
    expect(createPaymentGateway({ ...env, STRIPE_SECRET_KEY: "sk_test_x" }).mode).toBe("stripe");
  });
});

describe("Stripe gateway", () => {
  it("creates one intent per invoice, with an idempotency key", async () => {
    const create = vi.fn().mockResolvedValue({ id: "pi_1" });
    const gateway = createStripeGateway({ paymentIntents: { create } } as unknown as Stripe);

    const intent = await gateway.createPaymentIntent({
      invoiceId: "inv_1",
      organizationId: "org_1",
      amount: 12_550,
      currency: "GBP",
    });

    expect(intent).toEqual({ id: "pi_1" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 12_550,
        currency: "gbp",
        metadata: { invoiceId: "inv_1", organizationId: "org_1" },
      }),
      { idempotencyKey: "invoice_inv_1" },
    );
  });
});
