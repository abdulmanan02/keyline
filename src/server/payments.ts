import type { Prisma, Quote } from "@prisma/client";

import { DomainError } from "@/lib/errors";
import type { PaymentGateway } from "@/lib/payments/gateway";
import type { Actor } from "@/lib/roles";

type Tx = Prisma.TransactionClient;

/** Runs a function in a transaction with the actor's context. */
export type InTransaction = <T>(run: (tx: Tx) => Promise<T>) => Promise<T>;

/** Part of approving a quote, so an approved quote always has an invoice. */
export async function createInvoice(tx: Tx, actor: Actor, quote: Quote) {
  await tx.invoice.create({
    data: {
      organizationId: actor.organizationId,
      requestId: quote.requestId,
      quoteId: quote.id,
      amount: quote.amount,
      currency: quote.currency,
    },
  });
}

/**
 * Make sure an open invoice has a PaymentIntent. The gateway call happens outside any transaction,
 * and is safe to repeat, so a failure part way can simply be retried.
 */
export async function ensurePaymentIntent(
  inTransaction: InTransaction,
  actor: Actor,
  gateway: PaymentGateway,
  invoiceId: string,
) {
  const invoice = await inTransaction((tx) =>
    tx.invoice.findFirst({
      where: { id: invoiceId, organizationId: actor.organizationId },
      include: { payment: true },
    }),
  );
  if (!invoice) throw new DomainError("Invoice not found");
  if (invoice.status !== "OPEN") throw new DomainError("This invoice is not open");
  if (invoice.payment) return invoice.payment.stripePaymentIntentId;

  const intent = await gateway.createPaymentIntent({
    invoiceId,
    organizationId: actor.organizationId,
    amount: invoice.amount,
    currency: invoice.currency,
  });
  await inTransaction((tx) =>
    tx.payment.createMany({
      data: [
        {
          organizationId: actor.organizationId,
          invoiceId,
          stripePaymentIntentId: intent.id,
        },
      ],
      // Two people pressing "pay" at once get the same intent; keep one row.
      skipDuplicates: true,
    }),
  );
  return intent.id;
}
