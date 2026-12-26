import type { Prisma, ToolOutcome } from "@prisma/client";

import { DomainError } from "@/lib/errors";
import type { ChatResult, Message, Tool, ToolCall } from "@/lib/llm/types";
import type { Actor } from "@/lib/roles";

type Tx = Prisma.TransactionClient;

export type StoredMessage = Exclude<Message, { role: "user" }> | UserMessage;
/** `sentAt` is kept in the words the model saw, not worked out again from a date each time. */
type UserMessage = { role: "user"; content: string; sentAt: string };

/**
 * What the model is told before the first message. Saved with the conversation and sent unchanged on
 * every turn: a provider may refuse to carry on once anything before its own replies has changed,
 * and a new release, or just a renamed organization, would change it.
 */
export type Opening = { system: string; tools: Tool[] };

const MAX_MESSAGES = 200;

export async function startConversation(tx: Tx, actor: Actor, opening: Opening) {
  const { organizationId, userId } = actor;
  const { id } = await tx.assistantConversation.create({
    data: { organizationId, userId, opening: opening as unknown as Prisma.InputJsonObject },
  });
  return id;
}

export async function loadConversation(tx: Tx, actor: Actor, conversationId: string) {
  const conversation = await tx.assistantConversation.findFirst({
    where: { id: conversationId, organizationId: actor.organizationId, userId: actor.userId },
    include: { messages: { orderBy: { seq: "asc" } } },
  });
  if (!conversation) throw new DomainError("Conversation not found");
  if (conversation.messages.length >= MAX_MESSAGES) {
    throw new DomainError("This conversation is full. Start a new one.");
  }
  return {
    // Null for a conversation from before openings were saved.
    opening: conversation.opening as unknown as Opening | null,
    history: conversation.messages.map((row) => row.content as unknown as StoredMessage),
  };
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

export const toModelMessages = (history: StoredMessage[]): Message[] =>
  history.map((message) =>
    message.role === "user"
      ? { role: "user", content: `[Sent ${message.sentAt}]\n${message.content}` }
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
