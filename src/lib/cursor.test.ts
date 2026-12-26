import { describe, expect, it } from "vitest";

import { decodeCursor, encodeCursor } from "./cursor";

describe("cursor", () => {
  it("round-trips", () => {
    const cursor = { createdAt: new Date("2026-03-01T10:00:00.123Z"), id: "abc" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const date = "2026-03-01T10:00:00.123Z";
  it.each([undefined, "", "not-base64-json", encoded(["x", 1]), encoded([date, "a\u0000"])])(
    "treats %o as the first page",
    (value) => {
      expect(decodeCursor(value)).toBeNull();
    },
  );
});
