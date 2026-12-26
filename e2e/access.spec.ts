import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

import { e2eEnv } from "./env";
import { raiseRequest, see, signIn } from "./support";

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

test("a link into another of your organizations offers to take you there", async ({ browser }) => {
  // The owner of Acme also manages Birch.
  const owner = new PrismaClient({ datasourceUrl: e2eEnv().DIRECT_DATABASE_URL });
  await owner.membership.create({
    data: { userId: "user_acme_owner", organizationId: "org_birch", role: "MANAGER" },
  });
  await owner.$disconnect();

  const both = await signIn(browser, "owner@acme.test");
  await both.goto("/requests/request_birch_1");
  await both.getByRole("button", { name: "Switch to Birch Lettings" }).click();
  await expect(both.getByRole("heading", { name: "Kitchen tap is leaking" })).toBeVisible();
  await expect(both).toHaveURL(/request_birch_1/);

  expect((await both.goto("/requests/no-such-request"))?.status()).toBe(404);
  await see(both, "There is nothing here");
});
