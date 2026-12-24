import { describe, expect, it } from "vitest";

import { pickActiveMembership, type MembershipSummary } from "./membership";

const memberships: MembershipSummary[] = [
  { organizationId: "a", organizationName: "A", role: "OWNER" },
  { organizationId: "b", organizationName: "B", role: "TENANT" },
];

describe("pickActiveMembership", () => {
  it("returns the selected organization", () => {
    expect(pickActiveMembership(memberships, "b")?.role).toBe("TENANT");
  });

  it("falls back to the first when the selection is not one of the user's", () => {
    expect(pickActiveMembership(memberships, "someone-else")?.organizationId).toBe("a");
  });

  it("returns null for a user with no memberships", () => {
    expect(pickActiveMembership([], "a")).toBeNull();
  });
});
