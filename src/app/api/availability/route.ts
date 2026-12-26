import { z } from "zod";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { guardErrorResponse, requireRole } from "@/lib/guards";
import { idSchema } from "@/lib/ids";
import { ALL_ROLES } from "@/lib/roles";
import { withLogging } from "@/lib/route";
import { listFreeSlots } from "@/server/visits";

const query = z.object({ requestId: idSchema });

/** Free visit times for a request: GET /api/availability?requestId=... */
export const GET = withLogging("availability", async (request: Request) => {
  const params = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.success)
    return Response.json({ error: "A valid requestId is required" }, { status: 400 });

  try {
    const session = await auth();
    const actor = await requireRole(session?.activeMembership?.organizationId ?? "", ALL_ROLES);
    const slots = await db.$withRls(actor, (tx) => listFreeSlots(tx, actor, params.data.requestId));
    return Response.json({
      slots: slots.map(({ id, startsAt, endsAt }) => ({ id, startsAt, endsAt })),
    });
  } catch (error) {
    if (error instanceof DomainError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    return guardErrorResponse(error);
  }
});
