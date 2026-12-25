import { describe, expect, it } from "vitest";

import { zonedToUtc } from "./time";

describe("zonedToUtc", () => {
  it.each([
    ["2026-01-15T09:00", "2026-01-15T09:00:00.000Z"],
    ["2026-07-15T09:00", "2026-07-15T08:00:00.000Z"],
    ["2026-03-29T09:00", "2026-03-29T08:00:00.000Z"],
    ["2026-10-25T09:00", "2026-10-25T09:00:00.000Z"],
  ])("reads %s as UK time", (local, utc) => {
    expect(zonedToUtc(local)?.toISOString()).toBe(utc);
  });

  it("returns null for nonsense", () => {
    expect(zonedToUtc("tomorrow")).toBeNull();
  });
});
