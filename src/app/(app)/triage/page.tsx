import { Priority, RequestCategory, RequestStatus } from "@prisma/client";
import Link from "next/link";

import { styles } from "@/components/styles";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { formatDateTime, label } from "@/lib/labels";
import { STAFF_ROLES } from "@/lib/roles";
import { listForTriage, triageParams } from "@/server/requests";

type Option = { value: string; text: string };

function Filter(props: { name: string; title: string; value?: string; options: Option[] }) {
  return (
    <label className={styles.label}>
      {props.title}
      <select
        key={props.value ?? ""}
        name={props.name}
        defaultValue={props.value ?? ""}
        className={styles.input}
      >
        <option value="">All</option>
        {props.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    </label>
  );
}

const fromEnum = (values: object) =>
  Object.values(values).map((value: string) => ({ value, text: label(value) }));

export default async function TriagePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getPageContext(STAFF_ROLES);
  const params = triageParams.parse(await searchParams);
  const { requests, nextCursor, properties } = await db.$withRls(actor, async (tx) => ({
    ...(await listForTriage(tx, actor, params)),
    properties: await tx.property.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { name: "asc" },
    }),
  }));

  const filters = new URLSearchParams();
  for (const key of ["status", "priority", "category", "propertyId"] as const) {
    const value = params[key];
    if (value) filters.set(key, value);
  }
  const pageHref = (cursor?: string) => {
    const query = new URLSearchParams(filters);
    if (cursor) query.set("cursor", cursor);
    return `/triage?${query}`;
  };
  const now = new Date();

  return (
    <>
      <h1 className="text-2xl font-semibold">Triage</h1>
      <form action="/triage" className="mt-4 grid items-end gap-3 sm:grid-cols-5">
        <Filter
          name="status"
          title="Status"
          value={params.status}
          options={fromEnum(RequestStatus)}
        />
        <Filter
          name="priority"
          title="Priority"
          value={params.priority}
          options={fromEnum(Priority)}
        />
        <Filter
          name="category"
          title="Category"
          value={params.category}
          options={fromEnum(RequestCategory)}
        />
        <Filter
          name="propertyId"
          title="Property"
          value={params.propertyId}
          options={properties.map((p) => ({ value: p.id, text: p.name }))}
        />
        <button type="submit" className={styles.button}>
          Filter
        </button>
      </form>

      {requests.length === 0 ? (
        <p className={`mt-4 ${styles.muted}`}>No requests match.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {requests.map((request) => {
            const open = request.status !== "DONE" && request.status !== "CANCELLED";
            const overdue = open && request.slaDueAt !== null && request.slaDueAt < now;
            return (
              <li key={request.id} className={styles.card}>
                <Link href={`/requests/${request.id}`} className={`font-medium ${styles.link}`}>
                  {request.title}
                </Link>
                {overdue && <span className="ml-2 text-sm text-red-700">Overdue</span>}
                <p className={styles.muted}>
                  {label(request.status)} · {label(request.priority)} priority ·{" "}
                  {request.unit.property.name}, {request.unit.label} ·{" "}
                  {request.partner?.name ?? request.partner?.email ?? "Unassigned"} ·{" "}
                  {formatDateTime(request.createdAt)}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex gap-4">
        {params.cursor && (
          <Link href={pageHref()} className={styles.link}>
            First page
          </Link>
        )}
        {nextCursor && (
          <Link href={pageHref(nextCursor)} className={styles.link}>
            Next page
          </Link>
        )}
      </div>
    </>
  );
}
