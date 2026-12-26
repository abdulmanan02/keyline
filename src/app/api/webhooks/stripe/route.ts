import { parseEnv } from "@/env";
import { getWorkerDb } from "@/lib/db-worker";
import { withLogging } from "@/lib/route";
import { runJobsSoon } from "@/server/jobs/run";
import { handleStripeWebhook } from "@/server/stripe-webhook";

export const POST = withLogging("webhooks.stripe", async (request: Request) => {
  const { status, body } = await handleStripeWebhook(
    await request.text(),
    request.headers.get("stripe-signature"),
    { db: getWorkerDb(), secret: parseEnv(process.env).STRIPE_WEBHOOK_SECRET },
  );
  if (status === 200) runJobsSoon();
  return Response.json(body, { status });
});
