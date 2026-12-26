import { beforeAll, afterAll, describe, expect, it } from "vitest";

import { createDemoSession } from "./demo-login";
import { disconnect, owner } from "../../test/clients";

const demoId = "user_acme_tenant";

beforeAll(async () => {
  await owner.user.deleteMany({ where: { id: demoId } });
});
afterAll(async () => {
  await owner.user.deleteMany({ where: { id: demoId } });
  await disconnect();
});

describe("createDemoSession", () => {
  it("does nothing when the demo data is absent", async () => {
    await expect(createDemoSession(owner, "TENANT")).rejects.toThrow(/not loaded/);
  });

  it("will not sign in an account that only shares the id", async () => {
    await owner.user.create({ data: { id: demoId, email: "real.person@example.com" } });
    await expect(createDemoSession(owner, "TENANT")).rejects.toThrow(/not loaded/);
    await owner.user.delete({ where: { id: demoId } });
  });

  it("gives the demo account a session that ends in two hours", async () => {
    await owner.user.create({ data: { id: demoId, email: "tenant@acme.test" } });
    const now = new Date("2031-01-01T12:00:00Z");
    const { sessionToken, expires } = await createDemoSession(owner, "TENANT", now);
    expect(expires.toISOString()).toBe("2031-01-01T14:00:00.000Z");
    await expect(owner.session.findUnique({ where: { sessionToken } })).resolves.toMatchObject({
      userId: demoId,
    });
  });
});
