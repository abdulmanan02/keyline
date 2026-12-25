import type { PrismaClient } from "@prisma/client";
import Stripe from "stripe";

import { applyPaymentEvent, HANDLED_EVENTS, paymentEventSchema } from "@/server/payment-events";

type Result = { status: number; body: Record<string, unknown> };

type Options = { db: PrismaClient; secret: string };

/** Verify the signature over the exact bytes received, then act on the event. */
export async function handleStripeWebhook(
  body: string,
  signature: string | null,
  { db, secret }: Options,
): Promise<Result> {
  let verified: Stripe.Event;
  try {
    verified = Stripe.webhooks.constructEvent(body, signature ?? "", secret);
  } catch {
    return { status: 400, body: { error: "Invalid signature" } };
  }

  // Acknowledge event types we do not use, so Stripe stops sending them.
  if (!(HANDLED_EVENTS as readonly string[]).includes(verified.type)) {
    return { status: 200, body: { ignored: verified.type } };
  }
  const event = paymentEventSchema.safeParse(verified);
  if (!event.success) return { status: 400, body: { error: "Unexpected event shape" } };

  await db.$transaction((tx) => applyPaymentEvent(tx, event.data));
  return { status: 200, body: { received: true } };
}
