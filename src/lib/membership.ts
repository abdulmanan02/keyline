import type { Role } from "@prisma/client";

export type MembershipSummary = {
  organizationId: string;
  organizationName: string;
  role: Role;
};

/** The requested organization if the user belongs to it, otherwise their first one. */
export function pickActiveMembership(
  memberships: MembershipSummary[],
  activeOrganizationId: string | null | undefined,
): MembershipSummary | null {
  return (
    memberships.find((m) => m.organizationId === activeOrganizationId) ?? memberships[0] ?? null
  );
}
