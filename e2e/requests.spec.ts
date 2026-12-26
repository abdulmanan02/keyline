import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

import { e2eEnv } from "./env";
import { signIn } from "./support";

test("older requests can be reached, a page at a time", async ({ browser }) => {
  const owner = new PrismaClient({ datasourceUrl: e2eEnv().DIRECT_DATABASE_URL });
  await owner.maintenanceRequest.createMany({
    data: Array.from({ length: 25 }, (_, day) => ({
      organizationId: "org_birch",
      unitId: "unit_birch_1",
      createdById: "user_birch_tenant",
      title: `Old request ${day + 1}`,
      description: "Long since dealt with.",
      category: "OTHER" as const,
      status: "DONE" as const,
      createdAt: new Date(Date.UTC(2020, 0, day + 1)),
    })),
  });
  await owner.$disconnect();

  const tenant = await signIn(browser, "tenant@birch.test");
  const oldest = tenant.getByRole("link", { name: "Old request 1", exact: true });
  await tenant.goto("/requests");
  await expect(oldest).toHaveCount(0);

  await tenant.getByRole("link", { name: "Next page" }).click();
  await expect(oldest).toBeVisible();
  await expect(tenant.getByRole("link", { name: "Next page" })).toHaveCount(0);

  await tenant.getByRole("link", { name: "First page" }).click();
  await expect(oldest).toHaveCount(0);
});
