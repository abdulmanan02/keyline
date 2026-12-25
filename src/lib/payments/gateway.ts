import Stripe from "stripe";

import type { Env } from "../../env";
import { DomainError } from "../errors";

export type PaymentIntentInput = {
  invoiceId: string;
  organizationId: string;
  /** Minor units. */
  amount: number;
  currency: string;
};

export type PaymentGateway = {
  mode: "stripe" | "simulated";
  /** Creating twice for one invoice returns the same intent. */
  createPaymentIntent(input: PaymentIntentInput): Promise<{ id: string }>;
  clientSecret(paymentIntentId: string): Promise<string | null>;
};

export function createStripeGateway(stripe: Stripe): PaymentGateway {
  return {
    mode: "stripe",
    async createPaymentIntent({ invoiceId, organizationId, amount, currency }) {
      const intent = await stripe.paymentIntents.create(
        {
          amount,
          currency: currency.toLowerCase(),
          automatic_payment_methods: { enabled: true },
          metadata: { invoiceId, organizationId },
        },
        { idempotencyKey: `invoice_${invoiceId}` },
      );
      return { id: intent.id };
    },
    async clientSecret(paymentIntentId) {
      return (await stripe.paymentIntents.retrieve(paymentIntentId)).client_secret;
    },
  };
}

/** Stands in for Stripe when no key is configured, so the whole flow can run locally. */
export const simulatedGateway: PaymentGateway = {
  mode: "simulated",
  createPaymentIntent: async ({ invoiceId }) => ({ id: `pi_sim_${invoiceId}` }),
  clientSecret: async () => null,
};

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export function createPaymentGateway(env: Env): PaymentGateway {
  if (env.STRIPE_SECRET_KEY) return createStripeGateway(new Stripe(env.STRIPE_SECRET_KEY));
  // Never pretend to take money on a deployed site.
  if (!LOCAL_HOSTS.includes(new URL(env.APP_URL).hostname)) {
    throw new DomainError("Payments are not configured");
  }
  return simulatedGateway;
}
