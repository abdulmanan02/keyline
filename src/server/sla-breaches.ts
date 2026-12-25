import type { PrismaClient } from "@prisma/client";

import { audit } from "@/server/audit";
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

    for (const request of breached) {
      await audit(
        tx,
        { organizationId: request.organizationId, userId: null },
        {
          action: "request.sla_breached",
          entityType: "request",
          entityId: request.id,
          after: { slaDueAt: request.slaDueAt?.toISOString() ?? null },
        },
      );
      await notify(tx, "sla_breached", request.id);
    }
    return breached.length;
  });
}
