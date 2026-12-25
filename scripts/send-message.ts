// Pretend to be the messaging provider: pnpm message "+447700900001" "The tap is leaking"
import { signMessage } from "../src/server/inbound-messages";

async function main() {
  const [from, text] = process.argv.slice(2);
  const { APP_URL, INBOUND_WEBHOOK_SECRET } = process.env;
  if (!from || !text || !APP_URL || !INBOUND_WEBHOOK_SECRET) {
    throw new Error('Usage: pnpm message "+447700900001" "What is wrong"');
  }
  const body = JSON.stringify({ messageId: crypto.randomUUID(), from, text });
  const response = await fetch(new URL("/api/webhooks/messages", APP_URL), {
    method: "POST",
    headers: { "x-signature": signMessage(body, INBOUND_WEBHOOK_SECRET) },
    body,
  });
  console.log(response.status, await response.text());
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
