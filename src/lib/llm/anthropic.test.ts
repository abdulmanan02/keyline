import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import { createAnthropicLlm } from "./anthropic";
import type { Message } from "./types";

/** Server-sent events as the Messages API streams them. */
function sse(blocks: object[], stopReason: string) {
  const events: [string, object][] = [
    [
      "message_start",
      {
        message: {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-6",
          content: [],
          stop_reason: null,
          usage: { input_tokens: 10, output_tokens: 0, cache_read_input_tokens: 5 },
        },
      },
    ],
    ...blocks.flatMap((block, index): [string, object][] => {
      const { delta, ...start } = block as { delta?: object };
      return [
        ["content_block_start", { index, content_block: start }],
        ...(delta ? [["content_block_delta", { index, delta }] as [string, object]] : []),
        ["content_block_stop", { index }],
      ];
    }),
    ["message_delta", { delta: { stop_reason: stopReason }, usage: { output_tokens: 7 } }],
    ["message_stop", {}],
  ];
  const body = events
    .map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    .join("");
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

const thinking = {
  type: "thinking",
  thinking: "",
  signature: "",
  delta: { type: "signature_delta", signature: "sig" },
};
const text = { type: "text", text: "", delta: { type: "text_delta", text: "Let me check." } };
const toolUse = {
  type: "tool_use",
  id: "toolu_1",
  name: "getMyRequests",
  input: {},
  delta: { type: "input_json_delta", partial_json: "{}" },
};

function setup(...responses: Response[]) {
  const fetch = vi.fn();
  for (const response of responses) fetch.mockResolvedValueOnce(response);
  return { fetch, llm: createAnthropicLlm(new Anthropic({ apiKey: "test", fetch })) };
}
const sentBody = (fetch: ReturnType<typeof vi.fn>) => JSON.parse(fetch.mock.calls[0][1].body);

const request = {
  system: "Be brief.",
  messages: [{ role: "user", content: "Hi" }] as Message[],
  tools: [{ name: "getMyRequests", description: "List", inputSchema: { type: "object" } }],
};

describe("createAnthropicLlm", () => {
  it("streams text and reports tool calls", async () => {
    const { fetch, llm } = setup(sse([thinking, text, toolUse], "tool_use"));
    const onText = vi.fn();

    const result = await llm.chat({ ...request, onText });

    expect(onText).toHaveBeenCalledWith("Let me check.");
    expect(result).toMatchObject({
      content: "Let me check.",
      stopReason: "tool_use",
      toolCalls: [{ id: "toolu_1", name: "getMyRequests", input: {} }],
      usage: { inputTokens: 15, outputTokens: 7 },
    });
    expect(sentBody(fetch)).toMatchObject({
      model: "claude-opus-5-6",
      stream: true,
      fallbacks: "default",
      tools: [{ name: "getMyRequests", eager_input_streaming: true }],
    });
  });

  it("sends a previous reply back unchanged, thinking included", async () => {
    const { llm } = setup(sse([thinking, toolUse], "tool_use"));
    const first = await llm.chat(request);

    const next = setup(sse([text], "end_turn"));
    await next.llm.chat({
      ...request,
      messages: [
        ...request.messages,
        { role: "assistant", ...first },
        { role: "tool", results: [{ toolCallId: "toolu_1", content: "[]" }] },
      ],
    });

    const [, assistant, results] = sentBody(next.fetch).messages;
    expect(assistant.content[0]).toMatchObject({ type: "thinking", signature: "sig" });
    expect(results).toEqual({
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "[]" }],
    });
  });

  it("drops what a model left unfinished when another took over", async () => {
    const handover = {
      type: "fallback",
      from: { model: "claude-opus-5-6" },
      to: { model: "claude-opus-4-8" },
    };
    const second = { ...toolUse, id: "toolu_2" };
    const { llm } = setup(sse([thinking, text, toolUse, handover, thinking, second], "tool_use"));

    const result = await llm.chat(request);

    expect(result.toolCalls.map((call) => call.id)).toEqual(["toolu_2"]);
    expect(result.content).toBe("Let me check.");
    const kept = result.native?.content as { type: string }[];
    expect(kept.map((block) => block.type)).toEqual(["text", "fallback", "thinking", "tool_use"]);
  });

  it.each([
    ["refusal", "refused"],
    ["max_tokens", "truncated"],
    ["end_turn", "end"],
  ])("reads stop reason %s as %s", async (wire, expected) => {
    const { llm } = setup(sse([text], wire));
    await expect(llm.chat(request)).resolves.toMatchObject({ stopReason: expected });
  });
});
