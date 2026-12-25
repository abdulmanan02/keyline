"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useMemo, useState, type FormEvent } from "react";

import { styles } from "@/components/styles";

function CardForm() {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string>();
  const [paying, setPaying] = useState(false);

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setPaying(true);
    // On success Stripe redirects back here. The invoice is marked paid by the webhook, not by
    // the browser.
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: window.location.href },
    });
    setError(result.error.message);
    setPaying(false);
  }

  return (
    <form onSubmit={(event) => void pay(event)} className="flex flex-col gap-3">
      <PaymentElement />
      <button type="submit" disabled={!stripe || paying} className={`self-start ${styles.button}`}>
        Pay now
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}

export function StripePayForm(props: { publishableKey: string; clientSecret: string }) {
  const stripe = useMemo(() => loadStripe(props.publishableKey), [props.publishableKey]);
  return (
    <Elements stripe={stripe} options={{ clientSecret: props.clientSecret }}>
      <CardForm />
    </Elements>
  );
}
