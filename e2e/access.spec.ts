import { expect, test } from "@playwright/test";

import { raiseRequest, signIn } from "./support";

test("people see only what is theirs", async ({ browser, request }) => {
  const health = await request.get("/api/health");
  expect(await health.json()).toEqual({ status: "ok", checks: { database: "ok" } });
  expect(health.headers()["x-request-id"]).toBeTruthy();

  const tenant = await signIn(browser, "tenant@acme.test");
  const url = await raiseRequest(tenant, "Damp in the hall");

  await test.step("another organization cannot open the request", async () => {
    const outsider = await signIn(browser, "manager@birch.test");
    const response = await outsider.goto(url);
    expect(response?.status()).toBe(404);
  });

  await test.step("a partner who is not assigned cannot either", async () => {
    const partner = await signIn(browser, "partner@acme.test");
    expect((await partner.goto(url))?.status()).toBe(404);
  });

  await test.step("an id that could not exist is refused politely", async () => {
    const paths = ["/api/availability?requestId=%00", "/api/attachments/%00"];
    const replies = await Promise.all(paths.map((path) => tenant.request.get(path)));
    expect(replies.map((reply) => reply.status())).toEqual([400, 404]);
  });

  await test.step("a tenant cannot open the staff pages", async () => {
    await tenant.goto("/triage");
    await expect(tenant.getByRole("heading", { name: "Triage" })).toHaveCount(0);
  });

  await test.step("and nobody signed out gets anything", async () => {
    await expect((await request.get("/api/availability?requestId=x")).status()).toBe(401);
    await expect((await request.get("/api/cron/sla")).status()).toBe(401);
  });
});
