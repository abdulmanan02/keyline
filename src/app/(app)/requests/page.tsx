import Link from "next/link";

import { Pager } from "@/components/pager";
import { styles } from "@/components/styles";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { formatDateTime, label } from "@/lib/labels";
import { ALL_ROLES } from "@/lib/roles";
import { listParams, listRequests } from "@/server/requests";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function RequestsPage({ searchParams }: Props) {
  const actor = await getPageContext(ALL_ROLES);
  const { cursor } = listParams.parse(await searchParams);
  // Row level security narrows this to what a tenant raised or a partner was assigned.
  const { requests, nextCursor } = await db.$withRls(actor, (tx) =>
    listRequests(tx, actor, { cursor }),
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
      <Pager path="/requests" cursor={cursor} nextCursor={nextCursor} />
    </>
  );
}
