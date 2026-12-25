import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { sendMessage, type AssistantEvent } from "./conversation";
import { demoLlm } from "./demo-llm";
import { db, disconnect, fixtureActors, owner } from "../../../test/clients";
import { loadFixtures } from "../../../test/fixtures";
import { reply, scripted } from "../../../test/llm";
import type { Actor } from "../../lib/roles";

const { tenant, manager } = fixtureActors;

async function send(
  llm: Parameters<typeof sendMessage>[0]["llm"],
  text: string,
  { actor = tenant as Actor, conversationId = undefined as string | undefined } = {},
) {
  const events: AssistantEvent[] = [];
  await sendMessage(
    {
      actor,
      llm,
      emit: (event) => events.push(event),
      asUser: (context, run) => db.$withRls(context, run),
    },
    { conversationId, text },
  );
  const id = events.find((e) => e.type === "conversation")!.id;
  return { events, id };
}
const stored = async (conversationId: string) =>
  (
    await owner.assistantMessage.findMany({ where: { conversationId }, orderBy: { seq: "asc" } })
  ).map((row) => row.content as { role: string; content?: string });

beforeEach(() => loadFixtures(owner));
afterAll(disconnect);

describe("assistant conversation", () => {
  it("runs a tool under the user's rules and saves every turn", async () => {
    const llm = scripted(reply.tool("getMyRequests"), reply.text("You have one open request."));
    const { events, id } = await send(llm, "What have I got open?");

    expect(events.map((e) => e.type)).toEqual(["conversation", "tool", "text"]);
    expect((await stored(id)).map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "tool",
      "assistant",
    ]);
    // The second call carried the tool's answer back: only the tenant's own request.
    const results = llm.requests[1].messages.at(-1);
    expect(JSON.stringify(results)).toContain("request_1");
    expect(JSON.stringify(results)).not.toContain("request_2");
    expect(llm.requests[0].tools.map((t) => t.name)).not.toContain("createRequest");
  });

  it("replays earlier turns unchanged", async () => {
    const llm = scripted(reply.text("Hello."), reply.text("Still here."));
    const { id } = await send(llm, "Hi");
    await send(llm, "Are you there?", { conversationId: id });

    const [first, second] = llm.requests;
    expect(second.messages.slice(0, 1)).toEqual(first.messages);
    expect(second.messages).toHaveLength(3);
    expect(second.system).toBe(first.system);
  });

  it("answers a tool call left hanging before carrying on", async () => {
    const llm = scripted(reply.tool("getMyRequests", {}, "end"), reply.text("Sorry about that."));
    const { id } = await send(llm, "List");
    await send(llm, "Again", { conversationId: id });

    expect(llm.requests[1].messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "tool",
      "user",
    ]);
  });

  it("keeps a conversation private to its owner", async () => {
    const { id } = await send(scripted(reply.text("Hello.")), "Hi");

    await expect(
      send(scripted(), "Show me", { actor: manager, conversationId: id }),
    ).rejects.toThrow("Conversation not found");
    await expect(db.$withRls(manager, (tx) => tx.assistantMessage.findMany())).resolves.toEqual([]);
    await expect(
      db.$withRls(tenant, (tx) => tx.assistantMessage.updateMany({ data: { seq: 99 } })),
    ).rejects.toThrow("permission denied");
  });

  it("does not save a refused reply", async () => {
    const { events, id } = await send(scripted(reply.refused()), "Something odd");
    expect(events.at(-1)).toMatchObject({ type: "error" });
    expect((await stored(id)).map((m) => m.role)).toEqual(["user"]);
  });

  it("works with the demo responder", async () => {
    const { id } = await send(demoLlm, "my requests");
    expect((await stored(id)).at(-1)?.content).toContain("request_1");
  });
});
