"use client";

import { useState, type FormEvent } from "react";

import { styles } from "@/components/styles";
import type { AssistantEvent } from "@/server/assistant/conversation";

export type Line = { from: "you" | "assistant" | "note"; text: string };
export type Pending = { seq: number; actions: string[] };

const WORKING: Record<string, string> = {
  getMyRequests: "Looking up your requests…",
  getRequestStatus: "Checking the request…",
  listAvailableSlots: "Checking visit times…",
  bookVisit: "Booking the visit…",
  createRequest: "Raising the request…",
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

const LOST = "The connection was lost. Please try again.";

type Props = { conversationId?: string; initial: Line[]; initialPending: Pending | null };

export function Chat(props: Props) {
  const [conversationId, setConversationId] = useState(props.conversationId);
  const [lines, setLines] = useState(props.initial);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(props.initialPending);
  const busy = status !== null;

  /** Add text to the assistant line being written, or start another. */
  const write = (delta: string, newLine: boolean) =>
    setLines((current) => {
      const last = current.at(-1);
      return last?.from === "assistant" && !newLine
        ? [...current.slice(0, -1), { from: "assistant", text: last.text + delta }]
        : [...current, { from: "assistant", text: delta }];
    });
  const note = (text: string) => setLines((current) => [...current, { from: "note", text }]);

  async function post(payload: object) {
    setStatus("Thinking…");
    // The assistant may say something, use a tool and then say something else: two lines.
    let newLine = true;
    let finished = false;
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
        if (event.type === "conversation") {
          setConversationId(event.id);
          // Reloading now comes back to this conversation, not to another new one.
          window.history.replaceState(null, "", "/assistant");
        }
        if (event.type === "text") {
          write(event.delta, newLine);
          newLine = false;
        }
        if (event.type === "tool") {
          newLine = true;
          setStatus(WORKING[event.name] ?? "Working…");
        }
        if (event.type === "confirm") setPending({ seq: event.seq, actions: event.actions });
        if (event.type === "error") note(event.message);
        if (event.type === "done") finished = true;
      }
      if (!finished) note(LOST);
    } catch {
      note(LOST);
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
    setPending(null);
    setLines((current) => [...current, { from: "you", text: message }]);
    await post({ message });
  }

  async function answer(approve: boolean) {
    if (!pending || busy) return;
    const { seq } = pending;
    setPending(null);
    note(approve ? "You confirmed." : "You cancelled.");
    await post({ decision: { seq, approve } });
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
      {pending && (
        <section aria-label="Please confirm" className={`mt-4 ${styles.card}`}>
          <h2 className="font-semibold">Please confirm</h2>
          <ul className="my-2 list-disc pl-5">
            {pending.actions.map((action, index) => (
              <li key={index}>{action}</li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button type="button" className={styles.button} onClick={() => answer(true)}>
              Confirm
            </button>
            <button type="button" className={styles.secondaryButton} onClick={() => answer(false)}>
              Cancel
            </button>
          </div>
        </section>
      )}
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
