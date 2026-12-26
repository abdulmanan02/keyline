import { z } from "zod";

import { auth } from "@/auth";
import { parseEnv } from "@/env";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { guardErrorResponse, requireRole } from "@/lib/guards";
import { assistantMode, createAnthropic } from "@/lib/llm";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { ALL_ROLES, type Actor } from "@/lib/roles";
import { withLogging } from "@/lib/route";
import { report } from "@/lib/sentry";
import {
  decide,
  sendMessage,
  type AssistantEvent,
  type Session,
} from "@/server/assistant/conversation";
import { demoLlm } from "@/server/assistant/demo-llm";
import { runJobsSoon } from "@/server/jobs/run";

export const maxDuration = 60;

const body = z.union([
  z.object({
    conversationId: z.string().min(1).optional(),
    message: z.string().trim().min(1).max(2000),
  }),
  z.object({
    conversationId: z.string().min(1),
    decision: z.object({ seq: z.int().min(0), approve: z.boolean() }),
  }),
]);

const fail = (status: number, error: string) => Response.json({ error }, { status });

/** One chat turn. The reply streams back as one JSON event per line. */
export const POST = withLogging("assistant", async (request: Request, _: unknown, log) => {
  const env = parseEnv(process.env);
  // Cookies are SameSite=Lax; checking the origin as well costs nothing.
  if (request.headers.get("origin") !== new URL(env.APP_URL).origin) {
    return fail(403, "Wrong origin");
  }

  let actor: Actor;
  try {
    const session = await auth();
    actor = await requireRole(session?.activeMembership?.organizationId ?? "", ALL_ROLES);
  } catch (error) {
    return guardErrorResponse(error);
  }

  for (const limit of ["assistantBurst", "assistantDaily"] as const) {
    const rate = await rateLimit(db, limit, actor.userId, env.AUTH_SECRET);
    if (!rate.ok) return tooManyRequests(rate.retryAfter);
  }

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "Write a message of up to 2000 characters");
  const mode = assistantMode(env);
  if (mode === "off") return fail(503, "The assistant is not set up");
  const llm = mode === "demo" ? demoLlm : createAnthropic(env);

  // Sends any email that a confirmed change queued, once the reply has finished.
  runJobsSoon();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: AssistantEvent) => {
        // The reader may have gone; the turn still finishes and is saved.
        if (!request.signal.aborted) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      };
      try {
        const session: Session = {
          actor,
          llm,
          emit,
          asUser: (context, run) => db.$withRls(context, run),
        };
        const { data } = parsed;
        if ("decision" in data) {
          await decide(session, { conversationId: data.conversationId, ...data.decision });
        } else {
          await sendMessage(session, {
            conversationId: data.conversationId,
            text: data.message,
          });
        }
      } catch (error) {
        if (!(error instanceof DomainError)) {
          log.error({ err: error }, "assistant turn failed");
          await report(error, { route: "assistant" });
        }
        const message =
          error instanceof DomainError ? error.message : "Something went wrong. Please try again.";
        emit({ type: "error", message });
      }
      emit({ type: "done" });
      if (!request.signal.aborted) controller.close();
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" },
  });
});
