import { expect, test } from "@playwright/test";

import { see, signIn } from "./support";

test("a form keeps what was typed after an error, and clears once it has worked", async ({
  browser,
}) => {
  const tenant = await signIn(browser, "tenant@birch.test");
  const title = tenant.getByLabel("Title");

  await tenant.goto("/requests/new");
  await title.fill("Cracked window");
  await tenant.getByLabel("What is wrong?").fill("The corner is cracked and lets rain in.");
  await tenant.getByLabel("Category").selectOption("STRUCTURAL");
  const photo = { name: "crack.png", mimeType: "image/png", buffer: Buffer.from("x") };
  await tenant.getByLabel(/Photos/).setInputFiles(Array<typeof photo>(6).fill(photo));
  await tenant.getByRole("button", { name: "Send request" }).click();

  await see(tenant, "Attach up to 5 photos");
  await expect(title).toHaveValue("Cracked window");
  await expect(tenant.getByLabel("Category")).toHaveValue("STRUCTURAL");

  await tenant.getByLabel(/Photos/).setInputFiles([]);
  await tenant.getByRole("button", { name: "Send request" }).click();
  await tenant.waitForURL(/\/requests\/(?!new)\w+$/);

  const comment = tenant.getByLabel("Comment");
  await comment.fill("It is the kitchen window.");
  await tenant.getByRole("button", { name: "Add comment" }).click();
  await expect(tenant.getByRole("listitem").filter({ hasText: "kitchen window" })).toBeVisible();
  await expect(comment).toHaveValue("");
});
