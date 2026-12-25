import { expect, test } from "@playwright/test";

import { see, signIn } from "./support";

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
