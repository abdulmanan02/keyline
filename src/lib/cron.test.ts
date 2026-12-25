import { describe, expect, it } from "vitest";

import { hasCronSecret } from "./cron";

const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/jobs", {
    headers: authorization ? { authorization } : {},
  });

describe("hasCronSecret", () => {
  it("accepts the right bearer token only", () => {
    expect(hasCronSecret(request("Bearer s3cret"), "s3cret")).toBe(true);
    expect(hasCronSecret(request("Bearer wrong"), "s3cret")).toBe(false);
    expect(hasCronSecret(request("s3cret"), "s3cret")).toBe(false);
    expect(hasCronSecret(request(), "s3cret")).toBe(false);
  });
});
