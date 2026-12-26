import { parseEnv } from "@/env";
import { getWorkerDb } from "@/lib/db-worker";
import { withLogging } from "@/lib/route";
import { handleInboundMessage } from "@/server/inbound-messages";
import { runJobsSoon } from "@/server/jobs/run";

/** WhatsApp-style inbound messages: JSON signed with HMAC-SHA256 in the x-signature header. */
export const POST = withLogging("webhooks.messages", async (request: Request) => {
  const { status, body } = await handleInboundMessage(
    await request.text(),
    request.headers.get("x-signature"),
    { db: getWorkerDb(), secret: parseEnv(process.env).INBOUND_WEBHOOK_SECRET },
  );
  if (status === 200) runJobsSoon();
  return Response.json(body, { status });
});
