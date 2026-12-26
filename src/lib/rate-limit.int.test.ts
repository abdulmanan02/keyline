import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { clientAddress, LIMITS, rateLimit } from "./rate-limit";
import { db, disconnect, owner, worker } from "../../test/clients";

const secret = "test-secret";

beforeEach(async () => {
  await owner.rateLimit.deleteMany();
});
afterAll(disconnect);

describe("rateLimit", () => {
  it("allows up to the limit, then says when to come back", async () => {
    for (let i = 0; i < LIMITS.signInByEmail.limit; i++) {
      expect((await rateLimit(db, "signInByEmail", "a@example.com", secret)).ok).toBe(true);
    }
    const over = await rateLimit(db, "signInByEmail", "a@example.com", secret);
    expect(over.ok).toBe(false);
    expect(over.retryAfter).toBeGreaterThan(0);
    expect(over.retryAfter).toBeLessThanOrEqual(LIMITS.signInByEmail.seconds);
  });

  it("counts each subject and each limit separately", async () => {
    await rateLimit(db, "signInByEmail", "a@example.com", secret);
    await rateLimit(db, "signInByEmail", "b@example.com", secret);
    await rateLimit(worker, "webhookByAddress", "a@example.com", secret);
    const rows = await owner.rateLimit.findMany();
    expect(rows.map((row) => row.hits)).toEqual([1, 1, 1]);
    expect(JSON.stringify(rows)).not.toContain("example.com");
  });

  it("counts correctly when attempts arrive together", async () => {
    await Promise.all(
      Array.from({ length: 8 }, () => rateLimit(db, "webhookByAddress", "one", secret)),
    );
    await expect(owner.rateLimit.findMany()).resolves.toMatchObject([{ hits: 8 }]);
  });

  it("cannot be read or reset by the application's own roles", async () => {
    await rateLimit(db, "signInByEmail", "a@example.com", secret);
    for (const client of [db, worker]) {
      await expect(client.rateLimit.findMany()).rejects.toThrow(/permission denied/);
      await expect(client.rateLimit.deleteMany()).rejects.toThrow(/permission denied/);
    }
  });
});

describe("clientAddress", () => {
  it("takes the first forwarded address", () => {
    expect(clientAddress(new Headers({ "x-forwarded-for": "10.0.0.1, 10.0.0.2" }))).toBe(
      "10.0.0.1",
    );
    expect(clientAddress(new Headers())).toBe("unknown");
  });
});
