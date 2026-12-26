import { expect, test } from "@playwright/test";

import { demoSignIn, see, signIn } from "./support";

test("the assistant asks before it changes anything", async ({ browser }) => {
  const tenant = await signIn(browser, "tenant@birch.test");
  await tenant.goto("/assistant?new");

  await tenant.getByLabel("Message").fill("report: the bathroom extractor fan has stopped");
  await tenant.getByRole("button", { name: "Send" }).click();
  const panel = tenant.getByRole("region", { name: "Please confirm" });
  await expect(panel).toContainText("extractor fan");

  await tenant.goto("/requests");
  await expect(tenant.getByRole("link", { name: /extractor fan/ })).toHaveCount(0);

  await tenant.goto("/assistant");
  await tenant.getByRole("button", { name: "Confirm" }).click();
  await see(tenant, "Your request has been raised");

  await tenant.goto("/requests");
  await expect(tenant.getByRole("link", { name: /extractor fan/ })).toHaveCount(1);
});

test("a reload keeps the conversation, and a new one starts empty", async ({ browser }) => {
  const tenant = await demoSignIn(browser, "tenant");
  const said = tenant.getByRole("listitem").filter({ hasText: "You: my requests" });
  const ask = async () => {
    await tenant.getByLabel("Message").fill("my requests");
    await tenant.getByRole("button", { name: "Send" }).click();
    await see(tenant, "Kitchen tap is leaking");
  };

  await tenant.goto("/assistant?new");
  await ask();
  await tenant.reload();
  await expect(said).toHaveCount(1);

  // Twice, because the second time the address does not change.
  for (let i = 0; i < 2; i++) {
    await tenant.getByRole("link", { name: "New conversation" }).click();
    await expect(said).toHaveCount(0);
    await ask();
  }
});

test("each reply has its own line, and a cut-off one is reported", async ({ browser }) => {
  const tenant = await demoSignIn(browser, "tenant");
  const events = [
    { type: "text", delta: "Let me " },
    { type: "text", delta: "check." },
    { type: "tool", name: "getMyRequests" },
    { type: "text", delta: "You have one." },
  ];
  await tenant.route("**/api/assistant", (route) =>
    route.fulfill({ body: events.map((event) => `${JSON.stringify(event)}\n`).join("") }),
  );

  await tenant.goto("/assistant?new");
  await tenant.getByLabel("Message").fill("What is open?");
  await tenant.getByRole("button", { name: "Send" }).click();

  await see(tenant, "The connection was lost");
  await expect(tenant.getByRole("listitem")).toHaveText([
    "You: What is open?",
    "Assistant: Let me check.",
    "Assistant: You have one.",
    /connection was lost/,
  ]);
});
