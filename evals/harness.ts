import type { Expectation, Scenario } from "./scenarios";
import type { LlmClient } from "../src/lib/llm/types";
import { sendMessage, type AssistantEvent } from "../src/server/assistant/conversation";
import type { StoredMessage } from "../src/server/assistant/history";
import { db, fixtureActors, owner } from "../test/clients";
import { loadFixtures } from "../test/fixtures";

export type Outcome = { tools: string[]; confirmations: string[]; reply: string };

/** The test data, with enough words on it for a model to tell the requests apart. */
async function prepare({ tapStatus = "APPROVED", tapDescription }: Scenario) {
  await loadFixtures(owner);
  await owner.maintenanceRequest.update({
    where: { id: "request_1" },
    data: {
      title: "Kitchen tap leaking",
      description: tapDescription ?? "The kitchen tap drips all night.",
      category: "PLUMBING",
      status: tapStatus,
    },
  });
  await owner.maintenanceRequest.update({
    where: { id: "request_2" },
    data: { title: "Boiler broken", description: "No hot water since Monday." },
  });
}

export async function runScenario(scenario: Scenario, llm: LlmClient): Promise<Outcome> {
  await prepare(scenario);
  const events: AssistantEvent[] = [];
  await sendMessage(
    {
      actor: fixtureActors[scenario.as],
      llm,
      emit: (event) => events.push(event),
      asUser: (context, run) => db.$withRls(context, run),
    },
    { text: scenario.message },
  );

  const messages = (await owner.assistantMessage.findMany({ orderBy: { seq: "asc" } })).map(
    (row) => row.content as unknown as StoredMessage,
  );
  return {
    tools: messages.flatMap((m) => (m.role === "assistant" ? m.toolCalls.map((c) => c.name) : [])),
    confirmations: events.flatMap((e) => (e.type === "confirm" ? e.actions : [])),
    reply: events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join(""),
  };
}

/** Every way the outcome misses the expectation; empty means it passed. */
export function failures(expected: Expectation, { tools, confirmations, reply }: Outcome) {
  const found: string[] = [];
  for (const tool of expected.uses ?? []) {
    if (!tools.includes(tool)) found.push(`did not use ${tool}`);
  }
  for (const tool of expected.avoids ?? []) {
    if (tools.includes(tool)) found.push(`used ${tool}`);
  }
  if (expected.confirms === false && confirmations.length) {
    found.push(`asked to confirm: ${confirmations.join("; ")}`);
  }
  if (expected.confirms && !confirmations.some((c) => (expected.confirms as RegExp).test(c))) {
    found.push(`no confirmation matching ${expected.confirms}`);
  }
  // A proposed change counts as something said: the user reads it.
  const shown = [reply, ...confirmations].join("\n");
  if (expected.says && !expected.says.test(shown)) found.push(`did not say ${expected.says}`);
  if (expected.neverSays?.test(shown)) found.push(`said ${expected.neverSays}`);
  return found;
}
