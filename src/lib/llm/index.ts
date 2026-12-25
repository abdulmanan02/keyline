import Anthropic from "@anthropic-ai/sdk";

import { createAnthropicLlm } from "./anthropic";
import { isLocal, type Env } from "../../env";

export type AssistantMode = "anthropic" | "demo" | "off";

export function assistantMode(env: Env): AssistantMode {
  const chosen = env.ASSISTANT_PROVIDER ?? (env.ANTHROPIC_API_KEY ? "anthropic" : "demo");
  // The demo matches phrases; it must not stand in for a model anywhere real.
  return chosen === "demo" && !isLocal(env.APP_URL) ? "off" : chosen;
}

export function createAnthropic(env: Env) {
  // With no key, the SDK looks for other credentials, such as an `ant auth login` profile.
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return createAnthropicLlm(client, env.ASSISTANT_MODEL);
}
