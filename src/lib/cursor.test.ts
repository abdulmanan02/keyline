import { describe, expect, it } from "vitest";

import { decodeCursor, encodeCursor } from "./cursor";

describe("cursor", () => {
  it("round-trips", () => {
    const cursor = { createdAt: new Date("2026-03-01T10:00:00.123Z"), id: "abc" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each([undefined, "", "not-base64-json", Buffer.from('["x",1]').toString("base64url")])(
    "treats %o as the first page",
    (value) => {
      expect(decodeCursor(value)).toBeNull();
    },
  );
});
