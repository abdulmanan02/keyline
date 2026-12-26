import { expect, test } from "@playwright/test";

import { signIn } from "./support";

test("a manager's edit to a property shows at once and is kept", async ({ browser }) => {
  const manager = await signIn(browser, "manager@birch.test");
  await manager.goto("/properties/property_birch");
  const city = manager.getByLabel("City");

  await city.fill("Bath");
  const saved = manager.waitForResponse((response) => response.request().method() === "POST");
  await manager.getByRole("button", { name: "Save" }).click();
  await saved;
  await expect(manager.getByRole("button", { name: "Save" })).toBeEnabled();
  // The form must not fall back to the old value once the save is done.
  await expect(city).toHaveValue("Bath");

  await manager.reload();
  await expect(city).toHaveValue("Bath");
});
