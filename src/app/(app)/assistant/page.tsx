import Link from "next/link";

import { styles } from "@/components/styles";
import { parseEnv } from "@/env";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { assistantMode } from "@/lib/llm";
import { ALL_ROLES } from "@/lib/roles";
import { summarise } from "@/server/assistant/conversation";
import type { StoredMessage } from "@/server/assistant/history";

import { Chat, type Line, type Pending } from "./chat";

type Props = { searchParams: Promise<{ new?: string }> };

export default async function AssistantPage({ searchParams }: Props) {
  const actor = await getPageContext(ALL_ROLES);
  const mode = assistantMode(parseEnv(process.env));
  const startFresh = (await searchParams).new !== undefined;

  // Carry on the latest conversation unless a new one was asked for.
  const conversation = startFresh
    ? null
    : await db.$withRls(actor, (tx) =>
        tx.assistantConversation.findFirst({
          where: { organizationId: actor.organizationId, userId: actor.userId },
          include: { messages: { orderBy: { seq: "asc" } } },
          orderBy: { updatedAt: "desc" },
        }),
      );
  const lines: Line[] = (conversation?.messages ?? []).flatMap((row) => {
    const message = row.content as unknown as StoredMessage;
    if (message.role === "tool" || !message.content) return [];
    return [{ from: message.role === "user" ? "you" : "assistant", text: message.content }];
  });

  // A change still waiting for an answer is offered again after a reload.
  let pending: Pending | null = null;
  const seq = conversation?.pendingSeq;
  const waiting = seq != null ? conversation?.messages[seq]?.content : undefined;
  if (seq != null && waiting) {
    const message = waiting as unknown as StoredMessage;
    if (message.role === "assistant") {
      const actions = await summarise(message.toolCalls, actor, (context, run) =>
        db.$withRls(context, run),
      );
      if (actions.length) pending = { seq, actions };
    }
  }

  return (
    <>
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Assistant</h1>
        <Link href="/assistant?new" className={styles.link}>
          New conversation
        </Link>
      </div>
      {mode === "off" ? (
        <p className={`mt-4 ${styles.muted}`}>The assistant is not set up.</p>
      ) : (
        <>
          {mode === "demo" && (
            <p className={`mt-1 ${styles.muted}`}>
              Demo mode: no AI model is configured, so only a few set phrases work.
            </p>
          )}
          <Chat
            // A key of its own each time, so that asking for a new conversation clears the last one.
            key={conversation?.id ?? crypto.randomUUID()}
            conversationId={conversation?.id}
            initial={lines}
            initialPending={pending}
          />
        </>
      )}
    </>
  );
}
