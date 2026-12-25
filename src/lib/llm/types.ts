/**
 * What the application knows about a language model. Nothing outside lib/llm names a provider, so
 * another one is a new implementation of LlmClient.
 */
export type Tool = { name: string; description: string; inputSchema: Record<string, unknown> };

export type ToolCall = { id: string; name: string; input: unknown };

export type ToolResult = { toolCallId: string; content: string; isError?: boolean };

/**
 * The provider's own form of a reply. Some providers require it back unchanged on the next turn, so
 * it is stored with the message and only read by the provider that wrote it.
 */
export type NativeContent = { provider: string; content: unknown };

export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls: ToolCall[]; native?: NativeContent }
  | { role: "tool"; results: ToolResult[] };

export type StopReason = "end" | "tool_use" | "refused" | "truncated";

export type ChatRequest = {
  system: string;
  messages: Message[];
  tools: Tool[];
  onText?: (delta: string) => void;
  signal?: AbortSignal;
};

export type ChatResult = {
  content: string;
  /** Only run these when stopReason is "tool_use": otherwise their input may be cut off. */
  toolCalls: ToolCall[];
  stopReason: StopReason;
  native?: NativeContent;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
};

export type LlmClient = { chat(request: ChatRequest): Promise<ChatResult> };
