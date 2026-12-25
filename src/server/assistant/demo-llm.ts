import type { ChatResult, LlmClient, Message, ToolResult } from "@/lib/llm/types";

/**
 * A stand-in for a model on a developer's machine, so the chat, tools and confirmation can be tried
 * without an API key. It matches a few phrases and understands nothing else.
 */
const HELP =
  'This is the demo assistant: no AI model is configured. Try "my requests", "status <id>", ' +
  '"times <id>", "book <slotId> <requestId>" or "report: the kitchen tap is leaking".';

const REQUEST_ID = /\b(c[a-z0-9]{24}|request_[a-z0-9_]+)\b/;

const CATEGORIES: [RegExp, string][] = [
  [/tap|leak|pipe|drain|toilet|sink|water/i, "PLUMBING"],
  [/light|socket|electric|power|fuse/i, "ELECTRICAL"],
  [/heat|boiler|radiator/i, "HEATING"],
  [/oven|fridge|washing|dishwasher|cooker/i, "APPLIANCE"],
  [/roof|wall|window|door|ceiling|floor/i, "STRUCTURAL"],
];

function chooseCall(text: string): { name: string; input: object } | null {
  const requestId = REQUEST_ID.exec(text)?.[1];
  const report = /^report:?\s+([\s\S]+)/i.exec(text)?.[1]?.trim();
  if (report) {
    return {
      name: "createRequest",
      input: {
        title: report.split("\n")[0].slice(0, 80),
        description: report,
        category: CATEGORIES.find(([pattern]) => pattern.test(report))?.[1] ?? "OTHER",
      },
    };
  }
  const booking = /^book\s+(\S+)\s+(?:for\s+)?(\S+)/i.exec(text);
  if (booking) return { name: "bookVisit", input: { slotId: booking[1], requestId: booking[2] } };
  if (/\b(times?|slots?)\b/i.test(text) && requestId) {
    return { name: "listAvailableSlots", input: { requestId } };
  }
  if (requestId) return { name: "getRequestStatus", input: { requestId } };
  if (/\b(requests?|status|list)\b/i.test(text)) return { name: "getMyRequests", input: {} };
  return null;
}

type Item = Record<string, unknown>;

function line(item: Item) {
  if (item.slotId) return `- ${item.start} (slot ${item.slotId})`;
  return `- ${item.title}: ${String(item.status).toLowerCase()} (id ${item.requestId})`;
}

function report(result: ToolResult) {
  if (result.isError) return result.content;
  const value = JSON.parse(result.content) as Item | Item[];
  if (Array.isArray(value)) return value.length ? value.map(line).join("\n") : "Nothing to show.";
  if (value.booked) return `Booked for ${value.start}.`;
  if (value.created) return `Your request has been raised (id ${value.requestId}).`;
  const visit = value.visit ? ` A visit is booked for ${value.visit}.` : "";
  return `"${value.title}" is ${String(value.status).toLowerCase()}.${visit}`;
}

function reply(messages: Message[], toolNames: string[]) {
  const last = messages.at(-1);
  if (last?.role === "tool") return { content: last.results.map(report).join("\n"), call: null };

  // The first line is the "[Sent ...]" stamp added to every message.
  const text = last?.role === "user" ? last.content.replace(/^\[Sent [^\]]*\]\n/, "") : "";
  const call = chooseCall(text.trim());
  if (call && toolNames.includes(call.name)) return { content: "", call };
  return { content: HELP, call: null };
}

export const demoLlm: LlmClient = {
  async chat({ messages, tools, onText }): Promise<ChatResult> {
    const { content, call } = reply(
      messages,
      tools.map((tool) => tool.name),
    );
    if (content) onText?.(content);
    const toolCalls = call
      ? [{ id: `toolu_demo_${crypto.randomUUID().replace(/-/g, "")}`, ...call }]
      : [];
    return {
      content,
      toolCalls,
      stopReason: call ? "tool_use" : "end",
      model: "demo",
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  },
};
