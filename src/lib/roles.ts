import type { Role } from "@prisma/client";

export const ALL_ROLES: readonly Role[] = ["OWNER", "MANAGER", "TENANT", "PARTNER"];
export const STAFF_ROLES: readonly Role[] = ["OWNER", "MANAGER"];

/** Who is doing something, and in which organization. */
export type Actor = { userId: string; organizationId: string; role: Role };

export function isStaff(role: Role) {
  return STAFF_ROLES.includes(role);
}
