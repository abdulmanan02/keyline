import { expect, test } from "@playwright/test";

test("asking for too many sign-in links is refused", async ({ page }) => {
  const email = `flood-${Date.now()}@acme.test`;
  const ask = async () => {
    await page.goto("/signin");
    await page.getByRole("textbox", { name: "Email" }).fill(email);
    await page.getByRole("button", { name: /sign-in link/ }).click();
    await page.waitForURL(/verify-request|error=/);
  };

  for (let i = 0; i < 5; i++) await ask();
  await expect(page).toHaveURL(/verify-request/);

  await ask();
  await expect(page.getByRole("alert").filter({ hasText: "Too many" })).toBeVisible();
});

test("a failed sign-in says so", async ({ page }) => {
  await page.goto("/signin?error=OAuthAccountNotLinked");
  await expect(page.getByRole("alert").filter({ hasText: "already an account" })).toBeVisible();
  await page.goto("/signin?error=SomethingNew");
  await expect(page.getByRole("alert").filter({ hasText: "did not work" })).toBeVisible();
});
