import Anthropic from "@anthropic-ai/sdk";

import type { ChatRequest, ChatResult, LlmClient, Message, StopReason } from "./types";

export const DEFAULT_MODEL = "claude-opus-5-6";

const PROVIDER = "anthropic";
const MAX_ATTEMPTS = 3;

function toParam(message: Message): Anthropic.Beta.BetaMessageParam {
  if (message.role === "user") return { role: "user", content: message.content };

  if (message.role === "tool") {
    return {
      role: "user",
      content: message.results.map((result) => ({
        type: "tool_result",
        tool_use_id: result.toolCallId,
        content: result.content,
        is_error: result.isError,
      })),
    };
  }

  // Send our own reply back exactly as it came: thinking blocks are rejected if altered.
  if (message.native?.provider === PROVIDER) {
    return {
      role: "assistant",
      content: message.native.content as Anthropic.Beta.BetaContentBlockParam[],
    };
  }
  return {
    role: "assistant",
    content: [
      ...(message.content ? [{ type: "text" as const, text: message.content }] : []),
      ...message.toolCalls.map((call) => ({
        type: "tool_use" as const,
        id: call.id,
        name: call.name,
        input: call.input,
      })),
    ],
  };
}

function toStopReason(reason: Anthropic.Beta.BetaStopReason | null): StopReason {
  switch (reason) {
    case "tool_use":
      return "tool_use";
    case "end_turn":
    case "stop_sequence":
      return "end";
    case "max_tokens":
    case "model_context_window_exceeded":
      return "truncated";
    default:
      return "refused";
  }
}

/**
 * A model that declines part way through hands over to another, at a "fallback" block. What it had
 * been thinking or about to call was never finished: it must not be run, nor sent back later. The
 * text it wrote stands, since the user has seen it.
 */
function withoutUnfinished(content: Anthropic.Beta.BetaContentBlock[]) {
  const handover = content.findLastIndex((block) => block.type === "fallback");
  return content.filter(
    (block, index) => index > handover || block.type === "text" || block.type === "fallback",
  );
}

export function createAnthropicLlm(client: Anthropic, model = DEFAULT_MODEL): LlmClient {
  async function request({ system, messages, tools, onText, signal }: ChatRequest) {
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 64_000,
        system,
        messages: messages.map(toParam),
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
          // Inputs arrive unvalidated with this on; the caller checks each against its schema.
          eager_input_streaming: true,
        })),
        output_config: { effort: "medium" },
        // The system prompt, tools and history repeat every turn, so cache them.
        cache_control: { type: "ephemeral" },
        // If safety classifiers decline, the API retries on a fallback model in the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal },
    );
    if (onText) stream.on("text", onText);
    return stream.finalMessage();
  }

  return {
    async chat(chatRequest): Promise<ChatResult> {
      let streamed = false;
      const onText = (delta: string) => {
        streamed = true;
        chatRequest.onText?.(delta);
      };

      let message: Anthropic.Beta.BetaMessage | undefined;
      for (let attempt = 1; !message; attempt++) {
        try {
          message = await request({ ...chatRequest, onText });
        } catch (error) {
          // The SDK already retries API errors. What is left is a dropped stream or unreadable tool
          // input, worth another go only while the user has seen none of the reply.
          const retryable = !(error instanceof Anthropic.APIError) && !streamed;
          if (!retryable || attempt >= MAX_ATTEMPTS || chatRequest.signal?.aborted) throw error;
        }
      }

      const { usage } = message;
      const content = withoutUnfinished(message.content);
      return {
        content: content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""),
        toolCalls: content.flatMap((b) =>
          b.type === "tool_use" ? [{ id: b.id, name: b.name, input: b.input }] : [],
        ),
        stopReason: toStopReason(message.stop_reason),
        native: { provider: PROVIDER, content },
        model: message.model,
        usage: {
          inputTokens:
            usage.input_tokens +
            (usage.cache_creation_input_tokens ?? 0) +
            (usage.cache_read_input_tokens ?? 0),
          outputTokens: usage.output_tokens,
        },
      };
    },
  };
}
