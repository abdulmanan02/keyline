"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseEnv } from "@/env";
import { runAction, type ActionState } from "@/lib/action";
import { getActionContext } from "@/lib/context";
import { db } from "@/lib/db";
import { getWorkerDb } from "@/lib/db-worker";
import { DomainError } from "@/lib/errors";
import { createPaymentGateway } from "@/lib/payments/gateway";
import { buildSimulatedEvent } from "@/lib/payments/simulate";
import { STAFF_ROLES } from "@/lib/roles";
import { runJobs } from "@/server/jobs/run";
import { ensurePaymentIntent } from "@/server/payments";
import { handleStripeWebhook } from "@/server/stripe-webhook";

const invoiceInput = z.object({ invoiceId: z.string().min(1), requestId: z.string().min(1) });

export async function startPaymentAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const { invoiceId, requestId } = invoiceInput.parse(Object.fromEntries(formData));
    const gateway = createPaymentGateway(parseEnv(process.env));
    if (!gateway) throw new DomainError("Online payment is not set up");
    await ensurePaymentIntent((run) => db.$withRls(actor, run), actor, gateway, invoiceId);
    revalidatePath(`/requests/${requestId}`);
  });
}

const simulateInput = invoiceInput.extend({ outcome: z.enum(["succeeded", "declined"]) });

/** Local development only: play Stripe's part by sending ourselves a signed webhook. */
export async function simulatePaymentAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const { invoiceId, requestId, outcome } = simulateInput.parse(Object.fromEntries(formData));
    const env = parseEnv(process.env);
    if (createPaymentGateway(env)?.mode !== "simulated") {
      throw new DomainError("Simulation is off while Stripe keys are set");
    }

    // Looked up as the user, so only their own organization's payment can be simulated.
    const payment = await db.$withRls(actor, (tx) =>
      tx.payment.findFirst({
        where: { invoiceId, organizationId: actor.organizationId },
        include: { invoice: true },
      }),
    );
    if (!payment) throw new DomainError("Start the payment first");
    if (payment.invoice.status !== "OPEN") throw new DomainError("This invoice is not open");

    const secret = env.STRIPE_WEBHOOK_SECRET;
    const { payload, signature } = buildSimulatedEvent(
      payment.stripePaymentIntentId,
      payment.invoice.amount,
      outcome,
      secret,
    );
    await handleStripeWebhook(payload, signature, { db: getWorkerDb(), secret });
    // Wait for it here so the page shows the result.
    await runJobs();
    revalidatePath(`/requests/${requestId}`);
  });
}
