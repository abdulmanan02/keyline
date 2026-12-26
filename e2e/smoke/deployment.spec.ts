import { expect, test } from "@playwright/test";

// Read only, so it is safe to run against any deployment: it signs in as nobody and changes nothing.

test("the deployment is up and can reach its database", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(await health.json()).toEqual({ status: "ok", checks: { database: "ok" } });
});

test("a visitor is offered a way to sign in", async ({ page }) => {
  await page.goto("/signin");
  await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
});

test("pages cannot be framed by another site", async ({ request }) => {
  const headers = (await request.get("/signin")).headers();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});

test("a visitor cannot open the application", async ({ page }) => {
  await page.goto("/requests");
  await expect(page).toHaveURL(/\/signin/);
});

test("protected endpoints refuse unsigned calls", async ({ request }) => {
  expect((await request.get("/api/availability?requestId=x")).status()).toBe(401);
  expect((await request.get("/api/cron/jobs")).status()).toBe(401);
  expect((await request.post("/api/webhooks/stripe", { data: "{}" })).status()).toBe(400);
});
