import type { Quote } from "@prisma/client";

import { decideQuoteAction, submitQuoteAction } from "@/app/actions/quotes";
import { ActionForm } from "@/components/action-form";
import { styles } from "@/components/styles";
import { label } from "@/lib/labels";
import { formatMoney } from "@/lib/money";

type Props = {
  requestId: string;
  quotes: (Quote & { partner: { name: string | null; email: string } })[];
  canQuote: boolean;
  canDecide: boolean;
};

export function Quotes({ requestId, quotes, canQuote, canDecide }: Props) {
  if (quotes.length === 0 && !canQuote) return null;

  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">Quotes</h2>
      <ul className="flex flex-col gap-2">
        {quotes.map((quote) => (
          <li key={quote.id} className={styles.card}>
            <p className="font-medium">
              {formatMoney(quote.amount, quote.currency)} · {label(quote.status)}
            </p>
            <p className={styles.muted}>{quote.partner.name ?? quote.partner.email}</p>
            {quote.note && <p className="mt-1 whitespace-pre-wrap">{quote.note}</p>}
            {canDecide && quote.status === "PENDING" && (
              <div className="mt-3 flex items-start gap-2">
                {(["approve", "reject"] as const).map((decision) => (
                  <ActionForm
                    key={decision}
                    action={decideQuoteAction}
                    submitLabel={label(decision)}
                    secondary={decision === "reject"}
                  >
                    <input type="hidden" name="quoteId" value={quote.id} />
                    <input type="hidden" name="decision" value={decision} />
                  </ActionForm>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>

      {canQuote && (
        <ActionForm
          action={submitQuoteAction}
          submitLabel="Send quote"
          className="mt-3 flex flex-col gap-3"
        >
          <input type="hidden" name="requestId" value={requestId} />
          <label className={styles.label}>
            Amount (£)
            <input name="amount" inputMode="decimal" required className={styles.input} />
          </label>
          <label className={styles.label}>
            Note (optional)
            <textarea name="note" rows={2} maxLength={1000} className={styles.input} />
          </label>
        </ActionForm>
      )}
    </section>
  );
}
