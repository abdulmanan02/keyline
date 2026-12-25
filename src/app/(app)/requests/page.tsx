import Link from "next/link";

import { styles } from "@/components/styles";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { formatDateTime, label } from "@/lib/labels";
import { ALL_ROLES } from "@/lib/roles";

export default async function RequestsPage() {
  const actor = await getPageContext(ALL_ROLES);
  // Row level security narrows this to what a tenant raised or a partner was assigned.
  const requests = await db.$withRls(actor, (tx) =>
    tx.maintenanceRequest.findMany({
      where: { organizationId: actor.organizationId },
      include: { unit: { include: { property: { select: { name: true } } } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    }),
  );

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Requests</h1>
        {actor.role !== "PARTNER" && (
          <Link href="/requests/new" className={styles.button}>
            New request
          </Link>
        )}
      </div>
      {requests.length === 0 ? (
        <p className={`mt-4 ${styles.muted}`}>No requests yet.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {requests.map((request) => (
            <li key={request.id} className={styles.card}>
              <Link href={`/requests/${request.id}`} className={`font-medium ${styles.link}`}>
                {request.title}
              </Link>
              <p className={styles.muted}>
                {label(request.status)} · {label(request.priority)} priority ·{" "}
                {request.unit.property.name}, {request.unit.label} ·{" "}
                {formatDateTime(request.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
