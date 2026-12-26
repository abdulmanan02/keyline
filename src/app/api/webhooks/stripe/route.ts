import { parseEnv } from "@/env";
import { getWorkerDb } from "@/lib/db-worker";
import { clientAddress, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { withLogging } from "@/lib/route";
import { runJobsSoon } from "@/server/jobs/run";
import { handleStripeWebhook } from "@/server/stripe-webhook";

export const POST = withLogging("webhooks.stripe", async (request: Request) => {
  const env = parseEnv(process.env);
  const db = getWorkerDb();
  const subject = `stripe:${clientAddress(request.headers)}`;
  const rate = await rateLimit(db, "webhookByAddress", subject, env.AUTH_SECRET);
  if (!rate.ok) return tooManyRequests(rate.retryAfter);

  const { status, body } = await handleStripeWebhook(
    await request.text(),
    request.headers.get("stripe-signature"),
    { db, secret: env.STRIPE_WEBHOOK_SECRET },
  );
  if (status === 200) runJobsSoon();
  return Response.json(body, { status });
});
