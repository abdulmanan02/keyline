import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRequest, transitionRequest } from "./requests";
import { asActor, disconnect, fixtureActors, owner } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";

const { tenant, manager } = fixtureActors;
const input = {
  unitId: "unit_1",
  title: "Broken latch",
  description: "Front door",
  category: "OTHER" as const,
  priority: "LOW" as const,
};

const entriesFor = (entityId: string) =>
  owner.auditLog.findMany({ where: { entityId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });

beforeAll(() => loadFixtures(owner));
afterAll(disconnect);

describe("audit log", () => {
  it("records who changed what, including for users who cannot read the log", async () => {
    const { id } = await asActor(tenant, (tx) => createRequest(tx, tenant, input, []));
    await asActor(manager, (tx) => transitionRequest(tx, manager, id, "TRIAGED"));

    expect(await entriesFor(id)).toMatchObject([
      { action: "request.created", actorId: "tenant_1" },
      {
        action: "request.status_changed",
        actorId: "manager_a",
        before: { status: "NEW" },
        after: { status: "TRIAGED" },
      },
    ]);
  });

  it("keeps nothing when the change itself is rolled back", async () => {
    const { id } = await asActor(tenant, (tx) => createRequest(tx, tenant, input, []));
    const failing = asActor(manager, async (tx) => {
      await transitionRequest(tx, manager, id, "TRIAGED");
      throw new Error("later step failed");
    });

    await expect(failing).rejects.toThrow("later step failed");
    expect(await entriesFor(id)).toHaveLength(1);
  });
});
