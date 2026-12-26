import type { Role } from "@prisma/client";

export const DEMO_ROLES = ["OWNER", "MANAGER", "TENANT", "PARTNER"] as const satisfies Role[];

/** The seeded Acme accounts. Demo sign-in works for these four and nobody else. */
export function demoAccount(role: Role) {
  const label = role.toLowerCase();
  return { id: `user_acme_${label}`, email: `${label}@acme.test`, label };
}
