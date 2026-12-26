import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { decide, sendMessage, type AssistantEvent, type Session } from "./conversation";
import { demoLlm } from "./demo-llm";
import { TOOLS } from "./tools";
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

  it("keeps to what it was told at the start, whatever is renamed or reworded since", async () => {
    const llm = scripted(reply.text("Hello."), reply.text("Still here."));
    const { id } = await send(llm, "Hi");

    await owner.organization.update({ where: { id: "org_a" }, data: { name: "Renamed" } });
    const { description } = TOOLS.getMyRequests;
    TOOLS.getMyRequests.description = "Reworded in a later release.";
    try {
      await send(llm, "Are you there?", { conversationId: id });
    } finally {
      TOOLS.getMyRequests.description = description;
    }

    const [first, second] = llm.requests;
    expect(second.system).toBe(first.system);
    expect(second.tools).toEqual(first.tools);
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

describe("changes need a yes", () => {
  const newRequest = { title: "Tap leaking", description: "Under the sink.", category: "PLUMBING" };
  const count = () => owner.maintenanceRequest.count({ where: { title: "Tap leaking" } });

  async function propose(...then: Parameters<typeof scripted>) {
    const llm = scripted(reply.tool("createRequest", newRequest), ...then);
    const { id, events } = await send(llm, "My tap is leaking");
    const confirm = events.find((e) => e.type === "confirm")!;
    const answer = async (approve: boolean, actor: Actor = tenant) => {
      const session: Session = {
        actor,
        llm,
        emit: () => {},
        asUser: (context, run) => db.$withRls(context, run),
      };
      await decide(session, { conversationId: id, seq: confirm.seq, approve });
    };
    return { llm, id, confirm, answer };
  }

  it("proposes without doing", async () => {
    const { confirm } = await propose();
    expect(confirm.actions).toEqual([
      'Raise a medium priority request for One, 1: "Tap leaking" (Plumbing). Details: Under the sink.',
    ]);
    expect(await count()).toBe(0);
  });

  it("makes the change once, however often it is confirmed", async () => {
    const { answer, llm } = await propose(reply.text("Done."));
    const results = await Promise.allSettled([answer(true), answer(true)]);

    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await count()).toBe(1);
    expect(JSON.stringify(llm.requests[1].messages.at(-1))).toContain("created");
  });

  it("tells the model when the user says no", async () => {
    const { answer, llm } = await propose(reply.text("All right."));
    await answer(false);

    expect(await count()).toBe(0);
    expect(JSON.stringify(llm.requests[1].messages.at(-1))).toContain("declined");
    await expect(answer(true)).rejects.toThrow("already been answered");
  });

  it("drops the proposal if the user writes something else", async () => {
    const { answer, llm, id } = await propose(reply.text("No problem."));
    await send(llm, "Never mind", { conversationId: id });

    await expect(answer(true)).rejects.toThrow("already been answered");
    expect(await count()).toBe(0);
  });

  it("cannot be confirmed by someone else", async () => {
    const { answer } = await propose();
    await expect(answer(true, manager)).rejects.toThrow("Conversation not found");
    expect(await count()).toBe(0);
  });

  it("does not make a change it failed to describe", async () => {
    const spy = vi
      .spyOn(TOOLS.createRequest, "confirm")
      .mockRejectedValueOnce(new Error("The database dropped the connection"));
    const llm = scripted(reply.tool("createRequest", newRequest), reply.text("Sorry, try again."));
    await send(llm, "My tap is leaking");

    expect(await count()).toBe(0);
    spy.mockRestore();
  });

  it("asks before booking a time far down the list", async () => {
    await owner.maintenanceRequest.update({
      where: { id: "request_1" },
      data: { status: "APPROVED" },
    });
    await owner.visitSlot.createMany({
      data: Array.from({ length: 25 }, (_, day) => ({
        id: `later_${day}`,
        organizationId: "org_a",
        partnerId: "partner_1",
        startsAt: new Date(Date.UTC(2031, 1, day + 1, 9)),
        endsAt: new Date(Date.UTC(2031, 1, day + 1, 10)),
      })),
    });
    const llm = scripted(
      reply.tool("bookVisit", { requestId: "request_1", slotId: "later_24" }),
      reply.text("Booked."),
    );
    const { events } = await send(llm, "Book the last one");

    expect(events.some((e) => e.type === "confirm")).toBe(true);
    await expect(owner.visitSlot.findUnique({ where: { id: "later_24" } })).resolves.toMatchObject({
      requestId: null,
    });
  });

  it("makes none of the changes when one of them cannot be offered", async () => {
    const llm = scripted(
      {
        ...reply.tool("createRequest", newRequest),
        toolCalls: [
          ...reply.tool("createRequest", newRequest).toolCalls,
          ...reply.tool("bookVisit", { requestId: "request_1", slotId: "slot_free" }).toolCalls,
        ],
      },
      reply.text("One of those is not possible."),
    );
    const { events } = await send(llm, "Report it and book a visit");

    expect(events.some((e) => e.type === "confirm")).toBe(false);
    expect(await count()).toBe(0);
    const results = JSON.stringify(llm.requests[1].messages.at(-1));
    expect(results).toContain("cannot be booked");
    expect(results).toContain("on its own");
  });

  it("skips the question when the change could not happen", async () => {
    const llm = scripted(
      reply.tool("bookVisit", { requestId: "request_1", slotId: "slot_free" }),
      reply.text("That request is not ready for a visit."),
    );
    const { events } = await send(llm, "Book it");
    expect(events.some((e) => e.type === "confirm")).toBe(false);
  });
});

describe("tool call log", () => {
  const log = () =>
    owner.assistantToolCall.findMany({
      orderBy: { createdAt: "asc" },
      select: { name: true, outcome: true, error: true },
    });

  it("records what ran, what failed and what was declined", async () => {
    await send(
      scripted(
        reply.tool("getMyRequests"),
        reply.tool("getRequestStatus", { requestId: "request_2" }),
        reply.text("Done."),
      ),
      "Look",
    );
    expect(await log()).toEqual([
      { name: "getMyRequests", outcome: "SUCCEEDED", error: null },
      { name: "getRequestStatus", outcome: "FAILED", error: "Request not found" },
    ]);
  });

  it("lets staff read the log but not the conversation, and nobody change it", async () => {
    await send(scripted(reply.tool("getMyRequests"), reply.text("Done.")), "Look");

    await expect(db.$withRls(manager, (tx) => tx.assistantToolCall.count())).resolves.toBe(1);
    await expect(db.$withRls(manager, (tx) => tx.assistantMessage.count())).resolves.toBe(0);
    await expect(
      db.$withRls(fixtureActors.partner, (tx) => tx.assistantToolCall.count()),
    ).resolves.toBe(0);
    await expect(db.$withRls(tenant, (tx) => tx.assistantToolCall.deleteMany())).rejects.toThrow(
      "permission denied",
    );
  });
});
