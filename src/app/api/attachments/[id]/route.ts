import { auth } from "@/auth";
import { db } from "@/lib/db";
import { guardErrorResponse, requireRole } from "@/lib/guards";
import { idSchema } from "@/lib/ids";
import { ALL_ROLES } from "@/lib/roles";
import { withLogging } from "@/lib/route";
import { getStorage } from "@/lib/storage";

const notFound = () => Response.json({ error: "Not found" }, { status: 404 });

/** Redirect to a short-lived link for a photo, if the caller can see the event that holds it. */
export const GET = withLogging(
  "attachments",
  async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
    const id = idSchema.safeParse((await params).id);
    if (!id.success) return notFound();
    try {
      const session = await auth();
      const actor = await requireRole(session?.activeMembership?.organizationId ?? "", ALL_ROLES);
      const event = await db.$withRls(actor, (tx) =>
        tx.requestEvent.findFirst({
          where: { id: id.data, organizationId: actor.organizationId, type: "ATTACHMENT" },
          select: { attachmentKey: true },
        }),
      );
      if (!event?.attachmentKey) return notFound();
      return Response.redirect(await getStorage().downloadUrl(event.attachmentKey), 302);
    } catch (error) {
      return guardErrorResponse(error);
    }
  },
);
