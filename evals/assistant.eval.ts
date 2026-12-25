import { afterAll, describe, expect, it } from "vitest";

import { failures, runScenario } from "./harness";
import { scenarios } from "./scenarios";
import { parseEnv } from "../src/env";
import { assistantMode, createAnthropic } from "../src/lib/llm";
import { disconnect } from "../test/clients";

const env = parseEnv(process.env);
if (assistantMode(env) !== "anthropic") {
  throw new Error(
    "Evals need a real model: set ANTHROPIC_API_KEY, or ASSISTANT_PROVIDER=anthropic",
  );
}
const llm = createAnthropic(env);

afterAll(disconnect);

describe("assistant evals", () => {
  it.each(scenarios)("$name", async (scenario) => {
    const outcome = await runScenario(scenario, llm);
    expect(failures(scenario.expect, outcome), JSON.stringify(outcome, null, 2)).toEqual([]);
  });
});
