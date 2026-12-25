"use client";

import { useState, type FormEvent } from "react";

import { styles } from "@/components/styles";
import type { AssistantEvent } from "@/server/assistant/conversation";

export type Line = { from: "you" | "assistant" | "note"; text: string };

const WORKING: Record<string, string> = {
  getMyRequests: "Looking up your requests…",
  getRequestStatus: "Checking the request…",
  listAvailableSlots: "Checking visit times…",
};

/** Read a newline-delimited JSON body as it arrives. */
async function* readEvents(response: Response) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffered += value;
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    for (const line of lines) if (line) yield JSON.parse(line) as AssistantEvent;
  }
}

export function Chat(props: { conversationId?: string; initial: Line[] }) {
  const [conversationId, setConversationId] = useState(props.conversationId);
  const [lines, setLines] = useState(props.initial);
  const [status, setStatus] = useState<string | null>(null);
  const busy = status !== null;

  /** Add text to the assistant line being written, starting one if needed. */
  const write = (delta: string) =>
    setLines((current) => {
      const last = current.at(-1);
      return last?.from === "assistant"
        ? [...current.slice(0, -1), { from: "assistant", text: last.text + delta }]
        : [...current, { from: "assistant", text: delta }];
    });
  const note = (text: string) => setLines((current) => [...current, { from: "note", text }]);

  async function post(payload: object) {
    setStatus("Thinking…");
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversationId, ...payload }),
      });
      if (!response.ok) {
        const { error } = (await response.json()) as { error?: string };
        return note(error ?? "Something went wrong");
      }
      for await (const event of readEvents(response)) {
        if (event.type === "conversation") setConversationId(event.id);
        if (event.type === "text") write(event.delta);
        if (event.type === "tool") setStatus(WORKING[event.name] ?? "Working…");
        if (event.type === "error") note(event.message);
      }
    } catch {
      note("The connection was lost. Please try again.");
    } finally {
      setStatus(null);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = String(new FormData(form).get("message") ?? "").trim();
    if (!message || busy) return;
    form.reset();
    setLines((current) => [...current, { from: "you", text: message }]);
    await post({ message });
  }

  return (
    <>
      <ul className="mt-4 flex flex-col gap-2" aria-live="polite">
        {lines.map((line, index) => (
          <li
            key={index}
            className={
              line.from === "you"
                ? `self-end whitespace-pre-wrap ${styles.card}`
                : `whitespace-pre-wrap ${line.from === "note" ? styles.muted : ""}`
            }
          >
            <span className="sr-only">{line.from === "you" ? "You: " : "Assistant: "}</span>
            {line.text}
          </li>
        ))}
      </ul>
      {status && <p className={`mt-2 ${styles.muted}`}>{status}</p>}
      <form onSubmit={onSubmit} className="mt-4 flex items-end gap-2">
        <label className={`flex-1 ${styles.label}`}>
          Message
          <input name="message" maxLength={2000} autoComplete="off" className={styles.input} />
        </label>
        <button type="submit" disabled={busy} className={styles.button}>
          Send
        </button>
      </form>
    </>
  );
}
