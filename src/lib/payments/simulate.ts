import Stripe from "stripe";

export type SimulatedOutcome = "succeeded" | "declined";

/** A webhook like the one Stripe would send, signed with our secret. */
export function buildSimulatedEvent(
  paymentIntentId: string,
  amount: number,
  outcome: SimulatedOutcome,
  secret: string,
) {
  const payload = JSON.stringify({
    id: `evt_sim_${crypto.randomUUID()}`,
    object: "event",
    type: outcome === "succeeded" ? "payment_intent.succeeded" : "payment_intent.payment_failed",
    data: {
      object: {
        id: paymentIntentId,
        amount_received: outcome === "succeeded" ? amount : 0,
        last_payment_error: outcome === "declined" ? { message: "Your card was declined." } : null,
      },
    },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
  return { payload, signature };
}
