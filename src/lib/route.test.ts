import { describe, expect, it } from "vitest";

import { requestIdFrom } from "./request-id";
import { withLogging } from "./route";

describe("requestIdFrom", () => {
  it("keeps a sensible id and replaces anything else", () => {
    expect(requestIdFrom("abc-12345")).toBe("abc-12345");
    for (const bad of [null, "short", 'x"}\n{"level":"fatal', "a".repeat(65)]) {
      expect(requestIdFrom(bad)).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
});

describe("withLogging", () => {
  const request = new Request("http://localhost/api/thing");

  it("passes the response through", async () => {
    const handler = withLogging("thing", async () => new Response("ok", { status: 201 }));
    expect((await handler(request, {})).status).toBe(201);
  });

  it("turns an unexpected error into a 500 that leaks nothing", async () => {
    const handler = withLogging("thing", async () => {
      throw new Error("password is hunter2");
    });
    const response = await handler(request, {});
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("hunter2");
  });
});
