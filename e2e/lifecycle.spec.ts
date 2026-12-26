import { expect, test } from "@playwright/test";

import { raiseRequest, see, signIn } from "./support";

// A one pixel PNG.
const photo = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a fault from report to finished, paid work", async ({ browser }) => {
  const tenant = await signIn(browser, "tenant@acme.test");
  const manager = await signIn(browser, "manager@acme.test");
  const partner = await signIn(browser, "partner@acme.test");
  let url = "";

  await test.step("the tenant raises a request with a photo", async () => {
    url = await raiseRequest(tenant, "No hot water", photo);
    const image = tenant.getByRole("img", { name: /Photo attached/ });
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  });

  await test.step("the manager assigns and triages it", async () => {
    await manager.goto(url);
    await manager
      .getByLabel("Service partner")
      .selectOption({ label: "Acme Property Management partner" });
    await manager.getByRole("button", { name: "Assign" }).click();
    await see(manager, "Assigned to");
    await manager.getByRole("button", { name: "Mark as triaged" }).click();
    await see(manager, "moved it to triaged");
  });

  await test.step("the partner quotes", async () => {
    await partner.goto(url);
    await partner.getByLabel("Amount (£)").fill("125.50");
    await partner.getByRole("button", { name: "Send quote" }).click();
    await see(partner, "£125.50 · Pending");
  });

  await test.step("the manager approves and the payment succeeds", async () => {
    await manager.goto(url);
    await manager.getByRole("button", { name: "Approve" }).click();
    await see(manager, "£125.50 · Open");
    await manager.getByRole("button", { name: "Simulate payment" }).click();
    await see(manager, "£125.50 · Paid");
  });

  await test.step("a visit is booked", async () => {
    await partner.goto("/availability");
    // Further out than the demo data's free times, so this slot is the test's own.
    const day = new Date(Date.now() + 10 * 86_400_000);
    const shown = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
    const slot = (page: typeof partner) =>
      page.getByRole("listitem").filter({ hasText: shown.format(day) });
    await partner.getByLabel("Start").fill(`${day.toISOString().slice(0, 10)}T09:00`);
    await partner.getByRole("button", { name: "Add time" }).click();
    await expect(slot(partner)).toBeVisible();

    await tenant.goto(url);
    await slot(tenant).getByRole("button", { name: "Book" }).click();
    await see(tenant, "moved it to scheduled");
  });

  await test.step("the partner does the work", async () => {
    await partner.goto(url);
    await partner.getByRole("button", { name: "Start work" }).click();
    await partner.getByRole("button", { name: "Mark as done" }).click();
    await see(partner, "moved it to done");
  });

  await test.step("the tenant sees it done, but not the money", async () => {
    await tenant.goto(url);
    await see(tenant, "moved it to done");
    await expect(tenant.getByText("£125.50")).toHaveCount(0);
  });
});
