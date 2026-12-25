import { notFound } from "next/navigation";

import { addCommentAction } from "@/app/actions/requests";
import { ActionForm } from "@/components/action-form";
import { styles } from "@/components/styles";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { formatDateTime, label } from "@/lib/labels";
import { ALL_ROLES } from "@/lib/roles";

import { Timeline } from "./timeline";

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getPageContext(ALL_ROLES);
  const { id } = await params;
  const request = await db.$withRls(actor, (tx) =>
    tx.maintenanceRequest.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        unit: { include: { property: true } },
        events: {
          include: { actor: { select: { name: true, email: true } } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    }),
  );
  if (!request) notFound();
  const { unit } = request;

  return (
    <>
      <h1 className="text-2xl font-semibold">{request.title}</h1>
      <p className={`mt-1 ${styles.muted}`}>
        {label(request.status)} · {label(request.priority)} priority · {label(request.category)}
      </p>
      <p className={styles.muted}>
        {unit.property.name}, {unit.label}, {unit.property.addressLine}, {unit.property.city}
      </p>
      {request.slaDueAt && (
        <p className={styles.muted}>Due by {formatDateTime(request.slaDueAt)}</p>
      )}
      <p className="mt-4 whitespace-pre-wrap">{request.description}</p>

      <h2 className="mt-8 mb-3 text-lg font-semibold">History</h2>
      <Timeline events={request.events} />

      <ActionForm
        action={addCommentAction}
        submitLabel="Add comment"
        className="mt-4 flex flex-col gap-3"
      >
        <input type="hidden" name="requestId" value={request.id} />
        <label className={styles.label}>
          Comment
          <textarea name="body" required rows={3} className={styles.input} />
        </label>
      </ActionForm>
    </>
  );
}
