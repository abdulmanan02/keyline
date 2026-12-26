import type { PrismaClient } from "@prisma/client";

import { auditAll } from "@/server/audit";
import { notify } from "@/server/notifications/enqueue";

/**
 * Flag every unfinished request past its due time and tell the managers. The `slaBreachedAt: null`
 * condition makes each request flag once, however often or concurrently this runs.
 */
export async function flagSlaBreaches(db: PrismaClient, now = new Date()) {
  return db.$transaction(async (tx) => {
    const breached = await tx.maintenanceRequest.updateManyAndReturn({
      where: {
        slaDueAt: { lt: now },
        slaBreachedAt: null,
        status: { notIn: ["DONE", "CANCELLED"] },
      },
      data: { slaBreachedAt: now },
      select: { id: true, organizationId: true, slaDueAt: true },
    });

    // One statement each, so that a long backlog still fits in the transaction.
    await auditAll(
      tx,
      breached.map(({ id, organizationId, slaDueAt }) => ({
        actor: { organizationId, userId: null },
        entry: {
          action: "request.sla_breached",
          entityType: "request",
          entityId: id,
          after: { slaDueAt: slaDueAt?.toISOString() ?? null },
        },
      })),
    );
    await notify(tx, "sla_breached", ...breached.map(({ id }) => id));
    return breached.length;
  });
}
