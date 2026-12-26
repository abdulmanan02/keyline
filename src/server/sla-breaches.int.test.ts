import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { flagSlaBreaches } from "./sla-breaches";
import { disconnect, owner, worker } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";

const now = new Date("2030-01-10T12:00:00Z");
const due = (id: string, slaDueAt: string, status: "NEW" | "DONE" | "CANCELLED" = "NEW") =>
  owner.maintenanceRequest.update({
    where: { id },
    data: { slaDueAt: new Date(slaDueAt), status },
  });
const breachedAt = async (id: string) =>
  (await owner.maintenanceRequest.findUniqueOrThrow({ where: { id } })).slaBreachedAt;

beforeEach(async () => {
  await loadFixtures(owner);
  await owner.maintenanceRequest.updateMany({ data: { slaDueAt: null } });
});
afterAll(disconnect);

describe("flagSlaBreaches", () => {
  it("flags an overdue request once and queues one notice", async () => {
    await due("request_1", "2030-01-10T11:00:00Z");

    await expect(flagSlaBreaches(worker, now)).resolves.toBe(1);
    await expect(flagSlaBreaches(worker, new Date("2030-01-11T00:00:00Z"))).resolves.toBe(0);

    expect(await breachedAt("request_1")).toEqual(now);
    expect(await owner.job.count({ where: { dedupeKey: "notify:sla_breached:request_1" } })).toBe(
      1,
    );
    expect(await owner.auditLog.count({ where: { action: "request.sla_breached" } })).toBe(1);
  });

  it("counts each request once when two runs overlap", async () => {
    await due("request_1", "2030-01-10T11:00:00Z");
    await due("request_2", "2030-01-10T11:00:00Z");
    const [a, b] = await Promise.all([flagSlaBreaches(worker, now), flagSlaBreaches(worker, now)]);
    expect(a + b).toBe(2);
  });

  it("copes with a long backlog", async () => {
    const overdue = {
      organizationId: "org_a",
      unitId: "unit_1",
      createdById: "tenant_1",
      title: "Leak",
      description: "Leaking",
      category: "PLUMBING" as const,
      slaDueAt: new Date("2030-01-01T00:00:00Z"),
    };
    await owner.maintenanceRequest.createMany({ data: Array(4000).fill(overdue) });

    await expect(flagSlaBreaches(worker, now)).resolves.toBe(4000);
    expect(await owner.job.count()).toBe(4000);
    expect(await owner.auditLog.count({ where: { action: "request.sla_breached" } })).toBe(4000);
  });

  it("leaves alone work that is finished, cancelled or not yet due", async () => {
    await due("request_1", "2030-01-10T11:00:00Z", "DONE");
    await due("request_2", "2030-01-10T11:00:00Z", "CANCELLED");
    await due("request_b", "2030-01-10T13:00:00Z");
    await expect(flagSlaBreaches(worker, now)).resolves.toBe(0);
  });
});
