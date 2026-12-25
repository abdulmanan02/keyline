import type { Prisma, ToolOutcome } from "@prisma/client";

import { DomainError } from "@/lib/errors";
import { formatDateTime } from "@/lib/labels";
import type { ChatResult, Message, ToolCall } from "@/lib/llm/types";
import type { Actor } from "@/lib/roles";

type Tx = Prisma.TransactionClient;

export type StoredMessage = Exclude<Message, { role: "user" }> | UserMessage;
type UserMessage = { role: "user"; content: string; sentAt: string };

const MAX_MESSAGES = 200;

export async function startConversation(tx: Tx, actor: Actor) {
  const { organizationId, userId } = actor;
  const { id } = await tx.assistantConversation.create({ data: { organizationId, userId } });
  return id;
}

export async function loadHistory(tx: Tx, actor: Actor, conversationId: string) {
  const conversation = await tx.assistantConversation.findFirst({
    where: { id: conversationId, organizationId: actor.organizationId, userId: actor.userId },
    include: { messages: { orderBy: { seq: "asc" } } },
  });
  if (!conversation) throw new DomainError("Conversation not found");
  if (conversation.messages.length >= MAX_MESSAGES) {
    throw new DomainError("This conversation is full. Start a new one.");
  }
  return conversation.messages.map((row) => row.content as unknown as StoredMessage);
}

/** `seq` is unique per conversation, so two turns running at once cannot interleave. */
export async function append(
  tx: Tx,
  actor: Actor,
  conversationId: string,
  seq: number,
  message: StoredMessage,
  reply?: Pick<ChatResult, "model" | "usage">,
) {
  await tx.assistantMessage.create({
    data: {
      conversationId,
      organizationId: actor.organizationId,
      userId: actor.userId,
      seq,
      content: message as unknown as Prisma.InputJsonObject,
      model: reply?.model,
      inputTokens: reply?.usage.inputTokens,
      outputTokens: reply?.usage.outputTokens,
    },
  });
  await tx.assistantConversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });
}

/** The history as sent to the model. The stamp is derived from stored data, so it never changes. */
export const toModelMessages = (history: StoredMessage[]): Message[] =>
  history.map((message) =>
    message.role === "user"
      ? {
          role: "user",
          content: `[Sent ${formatDateTime(new Date(message.sentAt))}]\n${message.content}`,
        }
      : message,
  );

export async function setPending(tx: Tx, conversationId: string, seq: number | null) {
  await tx.assistantConversation.update({
    where: { id: conversationId },
    data: { pendingSeq: seq },
  });
}

/** True for exactly one caller, so a change confirmed twice is made once. */
export async function claimPending(tx: Tx, actor: Actor, conversationId: string, seq: number) {
  const { count } = await tx.assistantConversation.updateMany({
    where: { id: conversationId, userId: actor.userId, pendingSeq: seq },
    data: { pendingSeq: null },
  });
  return count === 1;
}

export async function logToolCall(
  tx: Tx,
  actor: Actor,
  conversationId: string,
  call: ToolCall,
  { outcome, error, durationMs }: { outcome: ToolOutcome; error?: string; durationMs: number },
) {
  // createMany: staff may read this table, so do not rely on the right to read the new row back.
  await tx.assistantToolCall.createMany({
    data: [
      {
        organizationId: actor.organizationId,
        userId: actor.userId,
        conversationId,
        callId: call.id,
        name: call.name,
        input: (call.input ?? {}) as Prisma.InputJsonValue,
        outcome,
        error: error?.slice(0, 500),
        durationMs,
      },
    ],
  });
}
