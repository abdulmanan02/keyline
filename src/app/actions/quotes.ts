"use server";

import { revalidatePath } from "next/cache";

import { parseEnv } from "@/env";
import { runAction, type ActionState } from "@/lib/action";
import { getActionContext } from "@/lib/context";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { createPaymentGateway } from "@/lib/payments/gateway";
import { STAFF_ROLES, type Actor } from "@/lib/roles";
import { report } from "@/lib/sentry";
import { runJobsSoon } from "@/server/jobs/run";
import { ensurePaymentIntent } from "@/server/payments";
import { decideQuote, decisionInput, quoteInput, submitQuote } from "@/server/quotes";

export async function submitQuoteAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(["PARTNER"]);
    const input = quoteInput.parse(Object.fromEntries(formData));
    await db.$withRls(actor, (tx) => submitQuote(tx, actor, input));
    revalidatePath(`/requests/${input.requestId}`);
  });
}

export async function decideQuoteAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const input = decisionInput.parse(Object.fromEntries(formData));
    const quote = await db.$withRls(actor, (tx) => decideQuote(tx, actor, input));
    if (input.decision === "approve") await startPayment(actor, quote.id);
    runJobsSoon();
    revalidatePath(`/requests/${quote.requestId}`);
  });
}

/**
 * Create the PaymentIntent straight after approval. The approval is already saved, so a gateway
 * problem does not undo it: the invoice then offers "Pay invoice", which tries again.
 */
async function startPayment(actor: Actor, quoteId: string) {
  const gateway = createPaymentGateway(parseEnv(process.env));
  if (!gateway) return;
  try {
    const invoice = await db.$withRls(actor, (tx) =>
      tx.invoice.findUniqueOrThrow({ where: { quoteId } }),
    );
    await ensurePaymentIntent((run) => db.$withRls(actor, run), actor, gateway, invoice.id);
  } catch (error) {
    logger.error({ err: error, quoteId }, "could not create a payment intent");
    await report(error, { route: "payments" });
  }
}
