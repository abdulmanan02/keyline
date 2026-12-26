import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";

import { checkHealth } from "./health";
import { db, disconnect } from "../../test/clients";

afterAll(disconnect);

describe("checkHealth", () => {
  it("is ok when the database answers", async () => {
    await expect(checkHealth(db)).resolves.toMatchObject({ status: 200, body: { status: "ok" } });
  });

  it("is unavailable, without saying why, when it does not", async () => {
    const broken = new PrismaClient({
      datasourceUrl: "postgresql://nobody:nothing@127.0.0.1:1/none?connect_timeout=2",
    });
    const result = await checkHealth(broken);
    expect(result).toEqual({
      status: 503,
      body: { status: "unavailable", checks: { database: "unreachable" } },
    });
    await broken.$disconnect();
  });
});
