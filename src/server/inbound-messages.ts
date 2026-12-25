import { createHmac, timingSafeEqual } from "node:crypto";

import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";

import { enqueue, type JobHandlers } from "@/server/jobs/queue";
import { createRequest, listUnitsForNewRequest, newRequestInput } from "@/server/requests";

const PROVIDER = "messages";

export const messageSchema = z.object({
  messageId: z.string().min(1).max(200),
  from: z.string().regex(/^\+[1-9]\d{6,14}$/, "Use the international format"),
  text: z.string().trim().min(1).max(4000),
});

export const signMessage = (body: string, secret: string) =>
  `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

function isSignedBy(body: string, signature: string | null, secret: string) {
  const expected = Buffer.from(signMessage(body, secret));
  const given = Buffer.from(signature ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Check the signature, store the message once and queue it. */
export async function handleInboundMessage(
  body: string,
  signature: string | null,
  { db, secret }: { db: PrismaClient; secret: string },
) {
  if (!isSignedBy(body, signature, secret)) {
    return { status: 401, body: { error: "Invalid signature" } };
  }
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return { status: 400, body: { error: "Body is not JSON" } };
  }
  const message = messageSchema.safeParse(json);
  if (!message.success) return { status: 400, body: { error: "Unexpected message shape" } };

  const { messageId } = message.data;
  const duplicate = await db.$transaction(async (tx) => {
    const { count } = await tx.webhookEvent.createMany({
      data: [{ provider: PROVIDER, externalId: messageId, payload: message.data }],
      skipDuplicates: true,
    });
    if (count === 0) return true;
    await enqueue(tx, "inbound.message", { messageId });
    return false;
  });
  return { status: 200, body: { received: true, duplicate } };
}

/** Run a transaction under one user's row level security, as a page request would. */
export type RunAsUser = <T>(
  context: { userId: string; organizationId?: string },
  run: (tx: Prisma.TransactionClient) => Promise<T>,
) => Promise<T>;

/**
 * Turn a message into a request from the tenant who sent it. A message from anyone else is stored
 * and otherwise ignored.
 */
export async function raiseRequestFromMessage(
  db: PrismaClient,
  asUser: RunAsUser,
  message: z.infer<typeof messageSchema>,
) {
  const sender = await db.user.findUnique({
    where: { phone: message.from },
    select: { id: true },
  });
  if (!sender) return null;

  const tenancies = await asUser({ userId: sender.id }, (tx) =>
    tx.membership.findMany({
      where: { userId: sender.id, role: "TENANT" },
      orderBy: { createdAt: "desc" },
    }),
  );
  const externalRef = `${PROVIDER}:${message.messageId}`;

  for (const { organizationId } of tenancies) {
    const actor = { userId: sender.id, organizationId, role: "TENANT" as const };
    const request = await asUser(actor, async (tx) => {
      const [unit] = await listUnitsForNewRequest(tx, actor);
      if (!unit) return null;

      const existing = await tx.maintenanceRequest.findFirst({ where: { externalRef } });
      if (existing) return existing;

      const input = newRequestInput.parse({
        unitId: unit.id,
        title: message.text.split("\n")[0].slice(0, 80),
        description: message.text,
        category: "OTHER",
        priority: "MEDIUM",
      });
      return createRequest(tx, actor, input, [], externalRef);
    });
    if (request) return request;
  }
  return null;
}

export function createInboundHandlers(db: PrismaClient, asUser: RunAsUser): JobHandlers {
  return {
    async "inbound.message"(payload) {
      const { messageId } = z.object({ messageId: z.string() }).parse(payload);
      const key = { provider_externalId: { provider: PROVIDER, externalId: messageId } };
      const stored = await db.webhookEvent.findUniqueOrThrow({ where: key });
      if (stored.processedAt) return;
      await raiseRequestFromMessage(db, asUser, messageSchema.parse(stored.payload));
      await db.webhookEvent.update({ where: key, data: { processedAt: new Date() } });
    },
  };
}
