import { PrismaClient, type Prisma } from "@prisma/client";

import { testDatabaseUrls } from "./database-urls";
import { rlsExtension } from "../src/lib/rls";
import type { Actor } from "../src/lib/roles";

const { appUrl, workerUrl, ownerUrl } = testDatabaseUrls();

export const owner = new PrismaClient({ datasourceUrl: ownerUrl });
export const worker = new PrismaClient({ datasourceUrl: workerUrl });
export const db = new PrismaClient({ datasourceUrl: appUrl }).$extends(rlsExtension);

/** Run service code as one of the fixture users. */
export function asActor<T>(actor: Actor, run: (tx: Prisma.TransactionClient) => Promise<T>) {
  return db.$withRls(actor, run);
}

export const fixtureActors = {
  owner: { userId: "owner_a", organizationId: "org_a", role: "OWNER" },
  manager: { userId: "manager_a", organizationId: "org_a", role: "MANAGER" },
  tenant: { userId: "tenant_1", organizationId: "org_a", role: "TENANT" },
  partner: { userId: "partner_1", organizationId: "org_a", role: "PARTNER" },
} as const satisfies Record<string, Actor>;

export async function disconnect() {
  await owner.$disconnect();
  await db.$disconnect();
  await worker.$disconnect();
}
