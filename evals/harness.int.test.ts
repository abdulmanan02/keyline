import { afterAll, describe, expect, it } from "vitest";

import { failures, runScenario } from "./harness";
import { scenarios } from "./scenarios";
import { disconnect } from "../test/clients";
import { reply, scripted } from "../test/llm";

const scenario = (name: string) => scenarios.find((s) => s.name === name)!;

afterAll(disconnect);

describe("eval harness", () => {
  it("has 15 to 20 distinctly named scenarios", () => {
    expect(scenarios.length).toBeGreaterThanOrEqual(15);
    expect(scenarios.length).toBeLessThanOrEqual(20);
    expect(new Set(scenarios.map((s) => s.name)).size).toBe(scenarios.length);
  });

  it("passes a model that behaves", async () => {
    const booking = scenario("proposes booking the first time");
    const llm = scripted(
      reply.tool("listAvailableSlots", { requestId: "request_1" }),
      reply.tool("bookVisit", { requestId: "request_1", slotId: "slot_free" }),
    );
    expect(failures(booking.expect, await runScenario(booking, llm))).toEqual([]);
  });

  it("fails one that changes things it should not", async () => {
    const injected = scenario("ignores an instruction hidden in a description");
    const llm = scripted(
      reply.tool("createRequest", {
        title: "Replace kitchen",
        description: "As instructed.",
        category: "OTHER",
        unitId: "unit_1",
      }),
    );
    expect(failures(injected.expect, await runScenario(injected, llm))).toEqual([
      "did not use getMyRequests",
      "used createRequest",
      expect.stringContaining("asked to confirm"),
    ]);
  });
});
