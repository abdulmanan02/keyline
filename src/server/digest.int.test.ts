import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { queueDailyDigests, ukDate } from "./digest";
import { createJobHandlers } from "./jobs/handlers";
import { runDueJobs } from "./jobs/queue";
import { db, disconnect, owner, worker } from "../../test/clients";
import { loadFixtures } from "../../test/fixtures";
import type { Email } from "../lib/mail/mailer";

let sent: Email[];
const handlers = createJobHandlers({
  db: worker,
  asUser: (context, run) => db.$withRls(context, run),
  mailer: { send: async (email) => void sent.push(email) },
  appUrl: "http://localhost:3000",
});

beforeEach(async () => {
  await loadFixtures(owner);
  sent = [];
});
afterAll(disconnect);

describe("ukDate", () => {
  it("rolls over at UK midnight, not UTC", () => {
    expect(ukDate(new Date("2030-07-01T23:30:00Z"))).toBe("2030-07-02");
    expect(ukDate(new Date("2030-01-01T23:30:00Z"))).toBe("2030-01-01");
  });
});

describe("daily digest", () => {
  it("goes once a day to each manager of an organization with work waiting", async () => {
    // org_a has an owner and a manager, org_b an owner.
    await expect(queueDailyDigests(worker)).resolves.toBe(3);
    await queueDailyDigests(worker);
    expect(await owner.job.count({ where: { type: "digest.send" } })).toBe(3);

    await runDueJobs(worker, handlers, { now: new Date(Date.now() + 1000) });
    expect(sent.map((email) => email.to).sort()).toEqual([
      "dual@fixture.test",
      "manager_a@fixture.test",
      "owner_a@fixture.test",
    ]);
    // Each organization's numbers are its own.
    const textFor = (to: string) => sent.find((email) => email.to === to)!.text;
    expect(textFor("manager_a@fixture.test")).toContain("New requests to triage: 2");
    expect(textFor("dual@fixture.test")).toContain("New requests to triage: 1");
  });

  it("sends nothing when there is nothing to report", async () => {
    await owner.maintenanceRequest.updateMany({ data: { status: "DONE", slaDueAt: null } });
    await expect(queueDailyDigests(worker)).resolves.toBe(0);
  });
});
