import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";

import { audit } from "@/server/audit";

export const HANDLED_EVENTS = [
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
] as const;

/** The parts of a Stripe event that matter here. */
export const paymentEventSchema = z.object({
  id: z.string().min(1),
  type: z.enum(HANDLED_EVENTS),
  data: z.object({
    object: z.object({
      id: z.string().min(1),
      amount_received: z.number().int().optional(),
      last_payment_error: z.object({ message: z.string().optional() }).nullish(),
    }),
  }),
});

export type PaymentEvent = z.infer<typeof paymentEventSchema>;

/**
 * Apply what Stripe reports. Safe to run more than once, and in any order: a success is final, so a
 * late failure notice cannot undo it.
 */
export async function applyPaymentEvent(tx: Prisma.TransactionClient, event: PaymentEvent) {
  const intent = event.data.object;
  const payment = await tx.payment.findUnique({
    where: { stripePaymentIntentId: intent.id },
    include: { invoice: true },
  });
  // Stripe can be quicker than our own insert. Failing here gets the event delivered again.
  if (!payment) throw new Error(`No payment yet for ${intent.id}`);

  const { invoice, organizationId } = payment;
  const system = { organizationId, userId: null };
  const succeeded = event.type === "payment_intent.succeeded";
  if (succeeded && intent.amount_received !== invoice.amount) {
    throw new Error(`Amount received for ${intent.id} does not match invoice ${invoice.id}`);
  }

  const { count } = await tx.payment.updateMany({
    where: { id: payment.id, status: { not: "SUCCEEDED" } },
    data: succeeded
      ? { status: "SUCCEEDED", lastError: null }
      : { status: "FAILED", lastError: intent.last_payment_error?.message ?? null },
  });
  if (count === 0) return;

  if (succeeded) {
    await tx.invoice.update({
      where: { id: invoice.id },
      data: { status: "PAID", paidAt: new Date() },
    });
  }
  await audit(tx, system, {
    action: succeeded ? "payment.succeeded" : "payment.failed",
    entityType: "payment",
    entityId: payment.id,
    before: { status: payment.status },
    after: { status: succeeded ? "SUCCEEDED" : "FAILED" },
  });
}

/** The queued half of the webhook: apply a recorded event and mark it processed, atomically. */
export async function processStripeEvent(db: PrismaClient, payload: unknown) {
  const { externalId } = z.object({ externalId: z.string() }).parse(payload);
  const key = { provider_externalId: { provider: "stripe", externalId } };

  await db.$transaction(async (tx) => {
    const stored = await tx.webhookEvent.findUniqueOrThrow({ where: key });
    if (stored.processedAt) return;
    await applyPaymentEvent(tx, paymentEventSchema.parse(stored.payload));
    await tx.webhookEvent.update({ where: key, data: { processedAt: new Date() } });
  });
}
