import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { transitionRequest } from "./requests";
import { addSlot, bookVisit, listFreeSlots } from "./visits";
import { asActor, disconnect, fixtureActors, owner } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";

const { manager, tenant, partner } = fixtureActors;
const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000);

const book = (requestId: string, actor: typeof tenant | typeof manager = tenant) =>
  asActor(actor, (tx) => bookVisit(tx, actor, { requestId, slotId: "slot_free" }));
const statusOf = async (id: string) =>
  (await owner.maintenanceRequest.findUniqueOrThrow({ where: { id } })).status;

beforeEach(async () => {
  await loadFixtures(owner);
  await owner.maintenanceRequest.update({
    where: { id: "request_1" },
    data: { status: "APPROVED" },
  });
});
afterAll(disconnect);

describe("visit booking", () => {
  it("lets a tenant see and book their partner's free time", async () => {
    const free = await asActor(tenant, (tx) => listFreeSlots(tx, tenant, "request_1"));
    expect(free.map((s) => s.id)).toEqual(["slot_free"]);

    await book("request_1");
    expect(await statusOf("request_1")).toBe("SCHEDULED");
  });

  it("gives a slot to only one of two people booking at once", async () => {
    await owner.maintenanceRequest.update({
      where: { id: "request_2" },
      data: { status: "APPROVED", partnerId: "partner_1" },
    });
    await owner.visitSlot.delete({ where: { id: "slot_booked" } });

    const results = await Promise.allSettled([book("request_1"), book("request_2", manager)]);

    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const statuses = [await statusOf("request_1"), await statusOf("request_2")];
    expect(statuses.sort()).toEqual(["APPROVED", "SCHEDULED"]);
  });

  it("frees the time again when staff cancel", async () => {
    await book("request_1");
    await asActor(manager, (tx) => transitionRequest(tx, manager, "request_1", "CANCELLED"));
    const slot = await owner.visitSlot.findUniqueOrThrow({ where: { id: "slot_free" } });
    expect(slot.requestId).toBeNull();
  });

  it("refuses overlapping and past times", async () => {
    const offer = (start: Date) =>
      asActor(partner, (tx) => addSlot(tx, partner, { start, minutes: 60 }));
    const start = tomorrow();
    await offer(start);
    await expect(offer(new Date(start.getTime() + 30 * 60_000))).rejects.toThrow("overlaps");
    await expect(offer(new Date(Date.now() - 1000))).rejects.toThrow("in the future");
  });
});
