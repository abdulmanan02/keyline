import { parseEnv } from "@/env";
import { getWorkerDb } from "@/lib/db-worker";
import { handleStripeWebhook } from "@/server/stripe-webhook";

export async function POST(request: Request) {
  const { status, body } = await handleStripeWebhook(
    await request.text(),
    request.headers.get("stripe-signature"),
    { db: getWorkerDb(), secret: parseEnv(process.env).STRIPE_WEBHOOK_SECRET },
  );
  return Response.json(body, { status });
}
