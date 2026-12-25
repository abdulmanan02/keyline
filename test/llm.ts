import type { ChatRequest, ChatResult, LlmClient, StopReason } from "../src/lib/llm/types";

const result = (fields: Partial<ChatResult>): ChatResult => ({
  content: "",
  toolCalls: [],
  stopReason: "end",
  model: "scripted",
  usage: { inputTokens: 1, outputTokens: 1 },
  ...fields,
});

let calls = 0;

export const reply = {
  text: (content: string) => result({ content }),
  refused: () => result({ stopReason: "refused" }),
  tool: (name: string, input: unknown = {}, stopReason: StopReason = "tool_use") =>
    result({ toolCalls: [{ id: `toolu_${++calls}`, name, input }], stopReason }),
};

/** A model that says exactly what a test tells it to, and records what it was asked. */
export function scripted(...replies: ChatResult[]) {
  const requests: ChatRequest[] = [];
  const llm: LlmClient & { requests: ChatRequest[] } = {
    requests,
    async chat(request) {
      requests.push({ ...request, messages: [...request.messages] });
      const next = replies.shift();
      if (!next) throw new Error("The script has run out");
      if (next.content) request.onText?.(next.content);
      return next;
    },
  };
  return llm;
}
