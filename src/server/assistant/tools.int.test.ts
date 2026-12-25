import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { changesData, describeChange, runTool, toolsFor } from "./tools";
import { db, disconnect, fixtureActors, owner } from "../../../test/clients";
import { loadFixtures } from "../../../test/fixtures";
import type { Actor } from "../../lib/roles";

const { manager, tenant, partner } = fixtureActors;
const call = (name: string, input: unknown = {}) => ({ id: "call_1", name, input });
const asUser: Parameters<typeof runTool>[2] = (context, run) => db.$withRls(context, run);
const run = (actor: Actor, name: string, input: unknown = {}) =>
  runTool(call(name, input), actor, asUser);
const data = async (actor: Actor, name: string, input: unknown = {}) =>
  JSON.parse((await run(actor, name, input)).content);

const newRequest = {
  title: "Tap leaking",
  description: "Under the sink.",
  category: "PLUMBING",
};

beforeEach(async () => {
  await loadFixtures(owner);
  await owner.maintenanceRequest.update({
    where: { id: "request_1" },
    data: { status: "APPROVED" },
  });
});
afterAll(disconnect);

describe("assistant tools", () => {
  it("offers each role only what it may do", () => {
    expect(toolsFor("PARTNER").map((t) => t.name)).toEqual([
      "getMyRequests",
      "getRequestStatus",
      "listAvailableSlots",
    ]);
    expect(toolsFor("TENANT")).toHaveLength(5);
    expect(toolsFor("TENANT")[4].inputSchema).toMatchObject({
      type: "object",
      required: expect.arrayContaining(["title", "description", "category"]),
    });
    expect(changesData("bookVisit")).toBe(true);
    expect(changesData("getMyRequests")).toBe(false);
    expect(changesData("toString")).toBe(false);
  });

  it("shows a tenant only their own requests, a manager all of them", async () => {
    const ids = async (actor: Actor) =>
      (await data(actor, "getMyRequests")).map((r: { requestId: string }) => r.requestId).sort();
    expect(await ids(tenant)).toEqual(["request_1"]);
    expect(await ids(manager)).toEqual(["request_1", "request_2"]);
  });

  it.each(["request_2", "request_b"])("does not reveal %s to another tenant", async (requestId) => {
    await expect(run(tenant, "getRequestStatus", { requestId })).resolves.toMatchObject({
      isError: true,
      content: "Request not found",
    });
  });

  it("describes a booking before making it", async () => {
    const booking = { requestId: "request_1", slotId: "slot_free" };
    const described = await describeChange(call("bookVisit", booking), tenant, asUser);
    expect(described.summary).toContain("Book a visit");
    expect(
      (await owner.visitSlot.findUniqueOrThrow({ where: { id: "slot_free" } })).requestId,
    ).toBe(null);

    await expect(data(tenant, "bookVisit", booking)).resolves.toMatchObject({ booked: true });
  });

  it("raises a request in the tenant's only unit", async () => {
    const described = await describeChange(call("createRequest", newRequest), tenant, asUser);
    expect(described.summary).toContain("One, 1");

    const { requestId } = await data(tenant, "createRequest", newRequest);
    await expect(
      owner.maintenanceRequest.findUniqueOrThrow({ where: { id: requestId } }),
    ).resolves.toMatchObject({ createdById: "tenant_1", unitId: "unit_1", priority: "MEDIUM" });
  });

  it("asks which unit when there are several", async () => {
    const described = await describeChange(call("createRequest", newRequest), manager, asUser);
    expect(described.result?.content).toContain("unit_1");
    expect(described.result?.content).toContain("unit_2");
  });

  it("refuses bad arguments, unknown tools and tools above the role", async () => {
    await expect(run(tenant, "createRequest", { title: "" })).resolves.toMatchObject({
      isError: true,
      content: expect.stringContaining("Invalid arguments"),
    });
    await expect(run(tenant, "dropDatabase")).resolves.toMatchObject({ isError: true });
    await expect(run(partner, "createRequest", newRequest)).resolves.toMatchObject({
      isError: true,
      content: "Your role cannot do that",
    });
    expect(await owner.maintenanceRequest.count()).toBe(3);
  });
});
