import { describe, expect, it } from "vitest";

import { formatMoney, parseAmount } from "./money";

describe("parseAmount", () => {
  it.each([
    ["125", 12500],
    ["125.5", 12550],
    [" 0.07 ", 7],
    ["1234567.89", 123456789],
  ])("reads %o as %i pence", (input, pence) => {
    expect(parseAmount(input)).toBe(pence);
  });

  it.each(["", "0", "0.00", "-5", "1,000", "12.345", "1e3", "12345678"])("rejects %o", (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});

describe("formatMoney", () => {
  it("shows pence as pounds", () => {
    expect(formatMoney(12550, "GBP")).toBe("£125.50");
  });
});
