import type { Invoice as InvoiceRow, Payment } from "@prisma/client";

import { simulatePaymentAction, startPaymentAction } from "@/app/actions/payments";
import { ActionForm } from "@/components/action-form";
import { styles } from "@/components/styles";
import { parseEnv } from "@/env";
import { label } from "@/lib/labels";
import { logger } from "@/lib/logger";
import { formatMoney } from "@/lib/money";
import { createPaymentGateway } from "@/lib/payments/gateway";

import { StripePayForm } from "./stripe-pay-form";

type Props = { invoice: InvoiceRow & { payment: Payment | null }; canPay: boolean };

export async function Invoice({ invoice, canPay }: Props) {
  const env = parseEnv(process.env);
  const open = invoice.status === "OPEN";
  const gateway = canPay && open ? createPaymentGateway(env) : null;
  const { payment } = invoice;
  // The rest of the page does not depend on Stripe answering.
  const clientSecret =
    gateway && payment
      ? await gateway.clientSecret(payment.stripePaymentIntentId).catch((error: unknown) => {
          logger.error({ err: error, invoiceId: invoice.id }, "could not load a payment intent");
          return null;
        })
      : null;

  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">Invoice</h2>
      <div className={styles.card}>
        <p className="font-medium">
          {formatMoney(invoice.amount, invoice.currency)} · {label(invoice.status)}
        </p>
        {open && payment?.status === "FAILED" && (
          <p className="text-sm text-red-700">
            The last payment failed{payment.lastError ? `: ${payment.lastError}` : ""}. Try again.
          </p>
        )}
        {canPay && open && !gateway && (
          <p className={styles.muted}>Online payment is not set up.</p>
        )}
        {gateway && !payment && (
          <ActionForm
            action={startPaymentAction}
            submitLabel="Pay invoice"
            className="mt-3 flex flex-col gap-3"
          >
            <input type="hidden" name="invoiceId" value={invoice.id} />
            <input type="hidden" name="requestId" value={invoice.requestId} />
          </ActionForm>
        )}
        {gateway?.mode === "simulated" && payment && (
          <div className="mt-3">
            <p className={styles.muted}>No Stripe keys are set, so payments are simulated.</p>
            <div className="mt-2 flex flex-wrap items-start gap-2">
              {(["succeeded", "declined"] as const).map((outcome) => (
                <ActionForm
                  key={outcome}
                  action={simulatePaymentAction}
                  submitLabel={
                    outcome === "succeeded" ? "Simulate payment" : "Simulate declined card"
                  }
                  secondary={outcome === "declined"}
                >
                  <input type="hidden" name="invoiceId" value={invoice.id} />
                  <input type="hidden" name="requestId" value={invoice.requestId} />
                  <input type="hidden" name="outcome" value={outcome} />
                </ActionForm>
              ))}
            </div>
          </div>
        )}
        {gateway?.mode === "stripe" && payment && !clientSecret && (
          <p className={styles.muted}>Payment is unavailable right now. Please try again later.</p>
        )}
        {clientSecret && env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY && (
          <div className="mt-3">
            <StripePayForm
              publishableKey={env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}
              clientSecret={clientSecret}
            />
          </div>
        )}
      </div>
    </section>
  );
}
