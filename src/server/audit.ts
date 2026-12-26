import type { Prisma } from "@prisma/client";

import type { Actor } from "@/lib/roles";

type Entry = {
  action: string;
  entityType: "property" | "unit" | "request" | "quote" | "invoice" | "payment" | "visit";
  entityId: string;
  before?: Prisma.InputJsonObject;
  after?: Prisma.InputJsonObject;
};

/** A null user is the system itself, for example a payment webhook. */
type AuditActor = Pick<Actor, "organizationId"> & { userId: string | null };

/** Record a change. Pass the transaction that makes the change, so both happen or neither. */
export function audit(tx: Prisma.TransactionClient, actor: AuditActor, entry: Entry) {
  return auditAll(tx, [{ actor, entry }]);
}

/** Many changes at once, in one statement. */
export async function auditAll(
  tx: Prisma.TransactionClient,
  changes: { actor: AuditActor; entry: Entry }[],
) {
  // createMany has no RETURNING, so roles that cannot read the log can still write to it.
  await tx.auditLog.createMany({
    data: changes.map(({ actor, entry }) => ({
      ...entry,
      organizationId: actor.organizationId,
      actorId: actor.userId,
    })),
  });
}
