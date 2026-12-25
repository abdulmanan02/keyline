import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { decideQuote, submitQuote } from "./quotes";
import { transitionRequest } from "./requests";
import { asActor, disconnect, fixtureActors, owner } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";
import type { Actor } from "../lib/roles";

const { manager, tenant, partner } = fixtureActors;
const otherPartner: Actor = { ...partner, userId: "partner_2" };

beforeAll(async () => {
  await loadFixtures(owner);
  await owner.quote.deleteMany();
  await owner.maintenanceRequest.update({
    where: { id: "request_1" },
    data: { status: "TRIAGED" },
  });
});
afterAll(disconnect);

const submit = (actor: Actor, amount = 12_000) =>
  asActor(actor, (tx) => submitQuote(tx, actor, { requestId: "request_1", amount }));
const decide = (quoteId: string, decision: "approve" | "reject") =>
  asActor(manager, (tx) => decideQuote(tx, manager, { quoteId, decision }));
const statusOfRequest = async () =>
  (await owner.maintenanceRequest.findUniqueOrThrow({ where: { id: "request_1" } })).status;

// These tests run in order and share one request.
describe("quotes", () => {
  it("can only come from the assigned partner", async () => {
    await expect(submit(otherPartner)).rejects.toThrow("Request not found");
    await expect(submit(manager)).rejects.toThrow("assigned partner");
  });

  it("goes back for another quote when rejected", async () => {
    const quote = await submit(partner);
    expect(await statusOfRequest()).toBe("QUOTED");
    await expect(submit(partner)).rejects.toThrow("not waiting");

    await decide(quote.id, "reject");
    expect(await statusOfRequest()).toBe("TRIAGED");
    await expect(decide(quote.id, "approve")).rejects.toThrow("already been decided");
  });

  it("undoes a decision if the request has been cancelled", async () => {
    const quote = await submit(partner, 9_000);
    await asActor(manager, (tx) => transitionRequest(tx, manager, "request_1", "CANCELLED"));

    await expect(decide(quote.id, "approve")).rejects.toThrow("not allowed");
    const stored = await owner.quote.findUniqueOrThrow({ where: { id: quote.id } });
    expect(stored.status).toBe("PENDING");
  });

  it("approves and records who decided", async () => {
    await owner.maintenanceRequest.update({
      where: { id: "request_1" },
      data: { status: "QUOTED" },
    });
    const pending = await owner.quote.findFirstOrThrow({ where: { status: "PENDING" } });
    await decide(pending.id, "approve");

    const stored = await owner.quote.findUniqueOrThrow({ where: { id: pending.id } });
    expect(stored).toMatchObject({ status: "APPROVED", decidedById: "manager_a" });
    expect(await statusOfRequest()).toBe("APPROVED");
  });

  it("is invisible to the tenant", async () => {
    await expect(asActor(tenant, (tx) => tx.quote.findMany())).resolves.toEqual([]);
  });
});
