import { describe, expect, it } from "vitest";

import { buildCalendarFile } from "./ics";

const event = {
  uid: "visit-1@keyline",
  start: new Date("2030-07-01T08:00:00Z"),
  end: new Date("2030-07-01T09:00:00Z"),
  summary: "Visit: tap; sink, pipe \\ drain",
  location: "1 High Street, Leeds",
  description: "First line\nSecond line",
};
const file = buildCalendarFile(event, new Date("2030-06-01T12:00:00Z"));

describe("buildCalendarFile", () => {
  it("writes times in UTC with CRLF line endings", () => {
    expect(file).toContain("\r\nDTSTART:20300701T080000Z\r\nDTEND:20300701T090000Z\r\n");
    expect(file).toContain("DTSTAMP:20300601T120000Z");
    expect(file.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(file.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("escapes text so it cannot add fields of its own", () => {
    expect(file).toContain("SUMMARY:Visit: tap\\; sink\\, pipe \\\\ drain");
    expect(file).toContain("DESCRIPTION:First line\\nSecond line");
  });

  it("folds long lines at 75 bytes without splitting characters", () => {
    const long = buildCalendarFile({ ...event, summary: "é".repeat(200) });
    for (const line of long.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(long.replace(/\r\n /g, "")).toContain(`SUMMARY:${"é".repeat(200)}`);
  });
});
