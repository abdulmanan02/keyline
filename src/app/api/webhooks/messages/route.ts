import { parseEnv } from "@/env";
import { getWorkerDb } from "@/lib/db-worker";
import { clientAddress, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { withLogging } from "@/lib/route";
import { handleInboundMessage } from "@/server/inbound-messages";
import { runJobsSoon } from "@/server/jobs/run";

/** WhatsApp-style inbound messages: JSON signed with HMAC-SHA256 in the x-signature header. */
export const POST = withLogging("webhooks.messages", async (request: Request) => {
  const env = parseEnv(process.env);
  const db = getWorkerDb();
  const subject = `messages:${clientAddress(request.headers)}`;
  const rate = await rateLimit(db, "webhookByAddress", subject, env.AUTH_SECRET);
  if (!rate.ok) return tooManyRequests(rate.retryAfter);

  const { status, body } = await handleInboundMessage(
    await request.text(),
    request.headers.get("x-signature"),
    { db, secret: env.INBOUND_WEBHOOK_SECRET },
  );
  if (status === 200) runJobsSoon();
  return Response.json(body, { status });
});
