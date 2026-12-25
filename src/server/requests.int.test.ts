import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addComment, createRequest } from "./requests";
import { asActor, disconnect, fixtureActors, owner } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";

const { tenant, partner } = fixtureActors;
const input = {
  unitId: "unit_1",
  title: "No hot water",
  description: "Since this morning",
  category: "HEATING" as const,
  priority: "URGENT" as const,
};
const photo = {
  key: "org_a/tenant_1/00000000-0000-0000-0000-000000000001",
  contentType: "image/png",
  size: 12,
};

beforeAll(() => loadFixtures(owner));
afterAll(disconnect);

describe("createRequest", () => {
  it("records the request, its first event and its photos", async () => {
    const { id } = await asActor(tenant, (tx) => createRequest(tx, tenant, input, [photo]));
    const request = await owner.maintenanceRequest.findUniqueOrThrow({
      where: { id },
      include: { events: true },
    });
    expect(request).toMatchObject({ status: "NEW", createdById: "tenant_1" });
    expect(request.slaDueAt).not.toBeNull();
    expect(request.events.map((e) => e.type).sort()).toEqual(["ATTACHMENT", "STATUS_CHANGE"]);
  });

  it("refuses a unit the tenant does not lease, and partners altogether", async () => {
    const other = asActor(tenant, (tx) =>
      createRequest(tx, tenant, { ...input, unitId: "unit_2" }, []),
    );
    await expect(other).rejects.toThrow("cannot raise");
    await expect(asActor(partner, (tx) => createRequest(tx, partner, input, []))).rejects.toThrow();
  });

  it("cannot point at another organization's file", async () => {
    const foreign = { ...photo, key: "org_b/someone/00000000-0000-0000-0000-000000000002" };
    const create = asActor(tenant, (tx) => createRequest(tx, tenant, input, [foreign]));
    await expect(create).rejects.toThrow(/RequestEvent_attachment_check/);
  });
});

describe("addComment", () => {
  it("adds to a request the actor can see, and not to one they cannot", async () => {
    const comment = (requestId: string) =>
      asActor(tenant, (tx) => addComment(tx, tenant, { requestId, body: "Any news?" }));
    await expect(comment("request_1")).resolves.toBeUndefined();
    await expect(comment("request_2")).rejects.toThrow("Request not found");
  });
});
