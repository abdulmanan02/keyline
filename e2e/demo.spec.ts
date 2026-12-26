import { expect, test } from "@playwright/test";

import { see } from "./support";

test("a demo visitor signs in as a role with one click", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("button", { name: "Sign in as manager" }).click();
  await see(page, "Signed in as manager@acme.test");

  await page.goto("/requests");
  await expect(page.getByRole("link", { name: "Bedroom radiator stays cold" })).toBeVisible();
});
