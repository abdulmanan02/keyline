import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { asActor, db, disconnect, fixtureActors, owner, worker } from "../../../test/clients";
import { loadFixtures } from "../../../test/fixtures";
import type { Email, Mailer } from "../../lib/mail/mailer";
import { createJobHandlers } from "../jobs/handlers";
import { runDueJobs } from "../jobs/queue";
import { decideQuote } from "../quotes";
import { createRequest, transitionRequest } from "../requests";
import { flagSlaBreaches } from "../sla-breaches";
import { bookVisit } from "../visits";

const { manager, tenant } = fixtureActors;

let sent: Email[];
let failFor: string | null;
const mailer: Mailer = {
  async send(email) {
    if (email.to === failFor) throw new Error("mailbox unavailable");
    sent.push(email);
  },
};

/** Run everything due, or due within `aheadMs`, including the jobs those jobs queue. */
function drain(aheadMs = 0) {
  const handlers = createJobHandlers({
    db: worker,
    asUser: (context, run) => db.$withRls(context, run),
    mailer,
    appUrl: "http://localhost:3000",
  });
  return runDueJobs(
    worker,
    handlers,
    aheadMs ? { now: new Date(Date.now() + aheadMs) } : undefined,
  );
}
const userId = async (email: string) =>
  (await owner.user.findUniqueOrThrow({ where: { email } })).id;
const recipients = async () => (await Promise.all(sent.map((email) => userId(email.to)))).sort();

const raise = () =>
  asActor(tenant, (tx) =>
    createRequest(
      tx,
      tenant,
      {
        unitId: "unit_1",
        title: "Boiler <broken>",
        description: "No hot water.",
        category: "HEATING",
        priority: "HIGH",
      },
      [],
    ),
  );

beforeEach(async () => {
  await loadFixtures(owner);
  sent = [];
  failFor = null;
});
afterAll(disconnect);

describe("notification emails", () => {
  it("tells each manager about a new request, once", async () => {
    const request = await raise();
    await drain();
    await drain();

    expect(await recipients()).toEqual(["manager_a", "owner_a"]);
    expect(sent[0].subject).toBe("New request: Boiler <broken>");
    expect(sent[0].html).toContain("Boiler &lt;broken&gt;");
    expect(sent[0].html).toContain(`http://localhost:3000/requests/${request.id}`);
    expect(sent[0].text).toContain("One, 1");
  });

  it("tells the partner when their quote is approved", async () => {
    await owner.maintenanceRequest.update({
      where: { id: "request_1" },
      data: { status: "QUOTED" },
    });
    await owner.invoice.deleteMany();
    await asActor(manager, (tx) =>
      decideQuote(tx, manager, { quoteId: "quote_1", decision: "approve" }),
    );
    await drain();

    expect(await recipients()).toEqual(["partner_1"]);
    expect(sent[0].text).toContain("£100.00");
  });

  it("tells the tenant and the partner when a visit is booked", async () => {
    await owner.maintenanceRequest.update({
      where: { id: "request_1" },
      data: { status: "APPROVED" },
    });
    await asActor(tenant, (tx) =>
      bookVisit(tx, tenant, { requestId: "request_1", slotId: "slot_free" }),
    );
    await drain();

    expect(await recipients()).toEqual(["partner_1", "tenant_1"]);
    for (const email of sent) {
      expect(email.attachments?.[0].filename).toBe("visit.ics");
      expect(email.attachments?.[0].content).toContain("DTSTART:20310101T090000Z");
    }
  });

  it("says nothing about a visit that was cancelled before the email went out", async () => {
    await owner.maintenanceRequest.update({
      where: { id: "request_1" },
      data: { status: "APPROVED" },
    });
    await asActor(tenant, (tx) =>
      bookVisit(tx, tenant, { requestId: "request_1", slotId: "slot_free" }),
    );
    await asActor(manager, (tx) => transitionRequest(tx, manager, "request_1", "CANCELLED"));
    await drain();

    expect(sent).toEqual([]);
    expect(await owner.job.findMany({ where: { lastError: { not: null } } })).toEqual([]);
  });

  it("tells each manager when a request goes overdue", async () => {
    await owner.maintenanceRequest.update({
      where: { id: "request_1" },
      data: { slaDueAt: new Date(Date.now() - 60_000) },
    });
    await flagSlaBreaches(worker);
    await drain();

    expect(await recipients()).toEqual(["manager_a", "owner_a"]);
    expect(sent[0].subject).toContain("Overdue");
  });

  it("retries only the recipient whose email failed", async () => {
    failFor = (await owner.user.findUniqueOrThrow({ where: { id: "manager_a" } })).email;
    await raise();
    await drain();
    expect(await recipients()).toEqual(["owner_a"]);

    failFor = null;
    await drain(60_000);
    expect(await recipients()).toEqual(["manager_a", "owner_a"]);
  });
});

describe("worker role", () => {
  it.each(["Session", "Account", "VerificationToken", "AuditLog"])("cannot read %s", async (t) => {
    await expect(worker.$queryRawUnsafe(`SELECT 1 FROM "${t}" LIMIT 1`)).rejects.toThrow(
      "permission denied",
    );
  });
});
