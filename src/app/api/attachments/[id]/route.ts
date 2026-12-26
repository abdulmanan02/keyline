import { auth } from "@/auth";
import { db } from "@/lib/db";
import { guardErrorResponse, requireRole } from "@/lib/guards";
import { ALL_ROLES } from "@/lib/roles";
import { withLogging } from "@/lib/route";
import { getStorage } from "@/lib/storage";

/** Redirect to a short-lived link for a photo, if the caller can see the event that holds it. */
export const GET = withLogging(
  "attachments",
  async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    try {
      const session = await auth();
      const actor = await requireRole(session?.activeMembership?.organizationId ?? "", ALL_ROLES);
      const event = await db.$withRls(actor, (tx) =>
        tx.requestEvent.findFirst({
          where: { id, organizationId: actor.organizationId, type: "ATTACHMENT" },
          select: { attachmentKey: true },
        }),
      );
      if (!event?.attachmentKey) return Response.json({ error: "Not found" }, { status: 404 });
      return Response.redirect(await getStorage().downloadUrl(event.attachmentKey), 302);
    } catch (error) {
      return guardErrorResponse(error);
    }
  },
);
