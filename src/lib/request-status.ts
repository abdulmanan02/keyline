import type { RequestStatus, Role } from "@prisma/client";

import { STAFF_ROLES } from "@/lib/roles";

/**
 * "manual" transitions are buttons on the request; "quote" ones only happen through a quote, and
 * "booking" ones by booking a visit time.
 */
export type Via = "manual" | "quote" | "booking";

type Transition = { from: RequestStatus; to: RequestStatus; roles: readonly Role[]; via: Via };

const move = (
  from: RequestStatus,
  to: RequestStatus,
  roles: readonly Role[],
  via: Via = "manual",
): Transition => ({ from, to, roles, via });

const staffAndPartner: readonly Role[] = [...STAFF_ROLES, "PARTNER"];

/**
 * Every allowed status change. The database repeats the tenant and partner rows of this table (see
 * the status_transitions migration), so change both together.
 */
export const TRANSITIONS: readonly Transition[] = [
  move("NEW", "TRIAGED", STAFF_ROLES),
  move("TRIAGED", "QUOTED", ["PARTNER"], "quote"),
  move("QUOTED", "APPROVED", STAFF_ROLES, "quote"),
  // A rejected quote sends the request back for another one.
  move("QUOTED", "TRIAGED", STAFF_ROLES, "quote"),
  move("APPROVED", "SCHEDULED", STAFF_ROLES),
  move("APPROVED", "SCHEDULED", [...STAFF_ROLES, "TENANT"], "booking"),
  move("SCHEDULED", "IN_PROGRESS", staffAndPartner),
  move("IN_PROGRESS", "DONE", staffAndPartner),
  move("NEW", "CANCELLED", [...STAFF_ROLES, "TENANT"]),
  move("TRIAGED", "CANCELLED", STAFF_ROLES),
  move("QUOTED", "CANCELLED", STAFF_ROLES),
  move("APPROVED", "CANCELLED", STAFF_ROLES),
  move("SCHEDULED", "CANCELLED", STAFF_ROLES),
  move("IN_PROGRESS", "CANCELLED", STAFF_ROLES),
];

export function canTransition(
  role: Role,
  from: RequestStatus,
  to: RequestStatus,
  via: Via = "manual",
) {
  return TRANSITIONS.some(
    (t) => t.from === from && t.to === to && t.via === via && t.roles.includes(role),
  );
}

/** The statuses this role can move a request to with a button. */
export function nextStatuses(role: Role, from: RequestStatus) {
  return TRANSITIONS.filter(
    (t) => t.from === from && t.via === "manual" && t.roles.includes(role),
  ).map((t) => t.to);
}
