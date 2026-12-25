import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { handleInboundMessage, signMessage } from "./inbound-messages";
import { createJobHandlers } from "./jobs/handlers";
import { runDueJobs } from "./jobs/queue";
import { db, disconnect, owner, worker } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";

const secret = "inbound-test-secret";
const handlers = createJobHandlers({
  db: worker,
  asUser: (context, run) => db.$withRls(context, run),
  mailer: { send: async () => {} },
  appUrl: "http://localhost:3000",
});

const message = (from: string, messageId = "msg-1") =>
  JSON.stringify({ messageId, from, text: "Kitchen tap is leaking\nIt drips all night." });
const receive = (body: string, signature = signMessage(body, secret)) =>
  handleInboundMessage(body, signature, { db: worker, secret });
const work = () => runDueJobs(worker, handlers, { now: new Date(Date.now() + 1000) });
const fromMessages = () =>
  owner.maintenanceRequest.findMany({ where: { externalRef: { not: null } } });

beforeEach(async () => {
  await loadFixtures(owner);
  await owner.user.update({ where: { id: "tenant_1" }, data: { phone: "+447700900001" } });
  await owner.user.update({ where: { id: "manager_a" }, data: { phone: "+447700900002" } });
});
afterAll(disconnect);

describe("inbound messages", () => {
  it("rejects an unsigned or altered message", async () => {
    const body = message("+447700900001");
    await expect(receive(body, "")).resolves.toMatchObject({ status: 401 });
    await expect(receive(body + " ", signMessage(body, secret))).resolves.toMatchObject({
      status: 401,
    });
    expect(await owner.webhookEvent.count()).toBe(0);
  });

  it("raises a request from the tenant who sent it", async () => {
    await receive(message("+447700900001"));
    await work();

    expect(await fromMessages()).toEqual([
      expect.objectContaining({
        organizationId: "org_a",
        createdById: "tenant_1",
        unitId: "unit_1",
        title: "Kitchen tap is leaking",
        status: "NEW",
      }),
    ]);
  });

  it("raises one request however often the message is delivered", async () => {
    const body = message("+447700900001");
    await receive(body);
    await work();
    await expect(receive(body)).resolves.toMatchObject({ body: { duplicate: true } });
    await work();

    // And if the job itself ran again after creating the request:
    await owner.webhookEvent.updateMany({ data: { processedAt: null } });
    await owner.job.updateMany({ where: { type: "inbound.message" }, data: { status: "PENDING" } });
    await work();

    expect(await fromMessages()).toHaveLength(1);
  });

  it.each([
    ["an unknown number", "+447700999999"],
    ["someone who is not a tenant", "+447700900002"],
  ])("ignores %s", async (_, from) => {
    await receive(message(from));
    await work();
    expect(await fromMessages()).toHaveLength(0);
  });
});
