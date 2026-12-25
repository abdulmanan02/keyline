import { RequestStatus, Role } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { canTransition, nextStatuses, type Via } from "./request-status";

// Written out by hand, independently of the module, one line per allowed edge and role.
const ALLOWED = `
  manual NEW TRIAGED OWNER
  manual NEW TRIAGED MANAGER
  manual NEW CANCELLED OWNER
  manual NEW CANCELLED MANAGER
  manual NEW CANCELLED TENANT
  quote TRIAGED QUOTED PARTNER
  manual TRIAGED CANCELLED OWNER
  manual TRIAGED CANCELLED MANAGER
  quote QUOTED APPROVED OWNER
  quote QUOTED APPROVED MANAGER
  quote QUOTED TRIAGED OWNER
  quote QUOTED TRIAGED MANAGER
  manual QUOTED CANCELLED OWNER
  manual QUOTED CANCELLED MANAGER
  manual APPROVED SCHEDULED OWNER
  manual APPROVED SCHEDULED MANAGER
  booking APPROVED SCHEDULED OWNER
  booking APPROVED SCHEDULED MANAGER
  booking APPROVED SCHEDULED TENANT
  manual APPROVED CANCELLED OWNER
  manual APPROVED CANCELLED MANAGER
  manual SCHEDULED IN_PROGRESS OWNER
  manual SCHEDULED IN_PROGRESS MANAGER
  manual SCHEDULED IN_PROGRESS PARTNER
  manual SCHEDULED CANCELLED OWNER
  manual SCHEDULED CANCELLED MANAGER
  manual IN_PROGRESS DONE OWNER
  manual IN_PROGRESS DONE MANAGER
  manual IN_PROGRESS DONE PARTNER
  manual IN_PROGRESS CANCELLED OWNER
  manual IN_PROGRESS CANCELLED MANAGER
`
  .trim()
  .split("\n")
  .map((line) => line.trim());

const statuses = Object.values(RequestStatus);
const vias: Via[] = ["manual", "quote", "booking"];
const everyEdge = vias.flatMap((via) =>
  statuses.flatMap((from) =>
    statuses.flatMap((to) => Object.values(Role).map((role) => ({ via, from, to, role }))),
  ),
);

describe("canTransition", () => {
  it("allows exactly the listed edges and nothing else", () => {
    const allowed = everyEdge
      .filter(({ via, from, to, role }) => canTransition(role, from, to, via))
      .map(({ via, from, to, role }) => `${via} ${from} ${to} ${role}`);
    expect(allowed.sort()).toEqual([...ALLOWED].sort());
  });

  it("treats DONE and CANCELLED as final", () => {
    for (const { via, from, to, role } of everyEdge) {
      if (from === "DONE" || from === "CANCELLED") {
        expect(canTransition(role, from, to, via)).toBe(false);
      }
    }
  });
});

describe("nextStatuses", () => {
  it("offers only manual moves for the role", () => {
    expect(nextStatuses("MANAGER", "QUOTED")).toEqual(["CANCELLED"]);
    expect(nextStatuses("PARTNER", "SCHEDULED")).toEqual(["IN_PROGRESS"]);
    expect(nextStatuses("TENANT", "TRIAGED")).toEqual([]);
  });
});
