import type { RequestStatus } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { submitQuote } from "./quotes";
import {
  addComment,
  assignPartner,
  createRequest,
  listRequests,
  transitionRequest,
} from "./requests";
import { asActor, disconnect, fixtureActors, owner } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";

const { manager, tenant, partner } = fixtureActors;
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

describe("transitionRequest", () => {
  const statusOf = async (id: string) =>
    (await owner.maintenanceRequest.findUniqueOrThrow({ where: { id } })).status;

  it("walks a request from new to done across the roles", async () => {
    const { id } = await asActor(tenant, (tx) => createRequest(tx, tenant, input, []));
    const move = (actor: typeof manager | typeof partner, to: RequestStatus, via?: "quote") =>
      asActor(actor, (tx) => transitionRequest(tx, actor, id, to, via));

    await asActor(manager, (tx) =>
      assignPartner(tx, manager, { requestId: id, partnerId: "partner_1" }),
    );
    await move(manager, "TRIAGED");
    await move(partner, "QUOTED", "quote");
    await move(manager, "APPROVED", "quote");
    await move(manager, "SCHEDULED");
    await move(partner, "IN_PROGRESS");
    await move(partner, "DONE");

    expect(await statusOf(id)).toBe("DONE");
    const changes = await owner.requestEvent.count({
      where: { requestId: id, type: "STATUS_CHANGE" },
    });
    expect(changes).toBe(7);
  });

  it("lets a tenant cancel only while the request is new", async () => {
    const { id } = await asActor(tenant, (tx) => createRequest(tx, tenant, input, []));
    await asActor(tenant, (tx) => transitionRequest(tx, tenant, id, "CANCELLED"));
    expect(await statusOf(id)).toBe("CANCELLED");

    const again = asActor(tenant, (tx) => transitionRequest(tx, tenant, id, "CANCELLED"));
    await expect(again).rejects.toThrow("not allowed");
  });

  it("is backed by the database when the application check is skipped", async () => {
    // request_1 belongs to tenant_1 and is assigned to partner_1; it is still NEW.
    const skip = asActor(tenant, (tx) =>
      tx.maintenanceRequest.update({ where: { id: "request_1" }, data: { status: "DONE" } }),
    );
    await expect(skip).rejects.toThrow(/permission denied|row-level security/);

    await owner.maintenanceRequest.update({
      where: { id: "request_1" },
      data: { status: "SCHEDULED" },
    });
    for (const data of [{ status: "DONE" as const }, { title: "Changed" }]) {
      const update = asActor(partner, (tx) =>
        tx.maintenanceRequest.update({ where: { id: "request_1" }, data }),
      );
      await expect(update).rejects.toThrow(/permission denied/);
    }
  });

  it("only assigns partners, and only by staff", async () => {
    const assign = (actor: typeof manager | typeof tenant, partnerId: string) =>
      asActor(actor, (tx) => assignPartner(tx, actor, { requestId: "request_2", partnerId }));
    await expect(assign(manager, "tenant_1")).rejects.toThrow("not a partner");
    await expect(assign(tenant, "partner_1")).rejects.toThrow("Only managers");
  });
});

describe("assignPartner", () => {
  it("cannot swap the partner while their quote is going in", async () => {
    await owner.quote.deleteMany({ where: { requestId: "request_1" } });
    await owner.maintenanceRequest.update({
      where: { id: "request_1" },
      data: { status: "TRIAGED", partnerId: "partner_1" },
    });
    const quoted = Promise.withResolvers<void>();
    const commit = Promise.withResolvers<void>();
    const quoting = asActor(partner, async (tx) => {
      await submitQuote(tx, partner, { requestId: "request_1", amount: 5_000 });
      quoted.resolve();
      await commit.promise;
    });
    await quoted.promise;

    const swap = expect(
      asActor(manager, (tx) =>
        assignPartner(tx, manager, { requestId: "request_1", partnerId: "partner_2" }),
      ),
    ).rejects.toThrow("cannot be changed");
    // Time for the swap to reach the row, which the quote has locked.
    await new Promise((resolve) => setTimeout(resolve, 300));
    commit.resolve();
    await quoting;
    await swap;

    await expect(
      owner.maintenanceRequest.findUnique({ where: { id: "request_1" } }),
    ).resolves.toMatchObject({ status: "QUOTED", partnerId: "partner_1" });
  });
});

describe("listRequests", () => {
  const page = (params: Parameters<typeof listRequests>[2], size: number) =>
    asActor(manager, (tx) => listRequests(tx, manager, params, size));

  it("pages through every request once, even when timestamps tie", async () => {
    await owner.maintenanceRequest.updateMany({
      where: { organizationId: "org_a" },
      data: { createdAt: new Date("2026-01-01T00:00:00Z") },
    });
    const total = await owner.maintenanceRequest.count({ where: { organizationId: "org_a" } });

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const result = await page({ cursor }, 2);
      seen.push(...result.requests.map((r) => r.id));
      cursor = result.nextCursor ?? undefined;
    } while (cursor);

    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
  });

  it("lists only a tenant's own to the tenant", async () => {
    const { requests } = await asActor(tenant, (tx) => listRequests(tx, tenant, {}, 50));
    expect(requests.length).toBeGreaterThan(1);
    expect(new Set(requests.map((r) => r.createdById))).toEqual(new Set(["tenant_1"]));
  });

  it("filters by property and status", async () => {
    const { requests } = await page({ propertyId: "property_2", status: "NEW" }, 10);
    expect(requests.map((r) => r.id)).toEqual(["request_2"]);
  });
});
