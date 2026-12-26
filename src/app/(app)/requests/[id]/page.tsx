import type { RequestStatus } from "@prisma/client";
import { notFound } from "next/navigation";

import { switchOrganization } from "@/app/actions/organization";
import { addCommentAction, assignPartnerAction, transitionAction } from "@/app/actions/requests";
import { auth } from "@/auth";
import { ActionForm } from "@/components/action-form";
import { styles } from "@/components/styles";
import { getPageContext } from "@/lib/context";
import { db } from "@/lib/db";
import { formatDateTime, label } from "@/lib/labels";
import { canTransition, nextStatuses } from "@/lib/request-status";
import { ALL_ROLES, isStaff, type Actor } from "@/lib/roles";
import { listPartners } from "@/server/requests";
import { listFreeSlots } from "@/server/visits";

import { Invoice } from "./invoice";
import { Quotes } from "./quotes";
import { Timeline } from "./timeline";
import { Visit } from "./visit";

const moveLabels: Partial<Record<RequestStatus, string>> = {
  TRIAGED: "Mark as triaged",
  SCHEDULED: "Mark as scheduled",
  IN_PROGRESS: "Start work",
  DONE: "Mark as done",
  CANCELLED: "Cancel request",
};

/**
 * Not in the organization being worked in. A link from an email may still be about another one this
 * person belongs to, so say where it is and offer to go there.
 */
async function Elsewhere({ requestId, actor }: { requestId: string; actor: Actor }) {
  const session = await auth();
  const others = (session?.memberships ?? []).filter(
    (membership) => membership.organizationId !== actor.organizationId,
  );
  for (const { organizationId, organizationName } of others) {
    const found = await db.$withRls({ userId: actor.userId, organizationId }, (tx) =>
      tx.maintenanceRequest.count({ where: { id: requestId, organizationId } }),
    );
    if (found === 0) continue;
    return (
      <form action={switchOrganization}>
        <h1 className="text-2xl font-semibold">This request is at {organizationName}</h1>
        <p className="mt-2">You are working in another organization at the moment.</p>
        <input type="hidden" name="organizationId" value={organizationId} />
        <button type="submit" className={`mt-4 ${styles.button}`}>
          Switch to {organizationName}
        </button>
      </form>
    );
  }
  notFound();
}

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getPageContext(ALL_ROLES);
  const { id } = await params;
  const request = await db.$withRls(actor, (tx) =>
    tx.maintenanceRequest.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        unit: { include: { property: true } },
        // Row level security returns none to tenants, and a partner only their own.
        quotes: {
          include: { partner: { select: { name: true, email: true } } },
          orderBy: { createdAt: "asc" },
        },
        invoices: { include: { payment: true }, orderBy: { createdAt: "asc" } },
        visit: true,
        events: {
          include: { actor: { select: { name: true, email: true } } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    }),
  );
  if (!request) return <Elsewhere requestId={id} actor={actor} />;
  const { unit } = request;
  const canAssign =
    isStaff(actor.role) && (request.status === "NEW" || request.status === "TRIAGED");
  const partners = canAssign ? await db.$withRls(actor, (tx) => listPartners(tx, actor)) : [];
  const moves = nextStatuses(actor.role, request.status);
  const canBook =
    request.visit === null && canTransition(actor.role, request.status, "SCHEDULED", "booking");
  const freeSlots = canBook
    ? await db.$withRls(actor, (tx) => listFreeSlots(tx, actor, request.id))
    : [];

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
        <p className={styles.muted}>
          Due by {formatDateTime(request.slaDueAt)}
          {request.slaBreachedAt && <strong className="text-red-600"> · Missed</strong>}
        </p>
      )}
      <p className="mt-4 whitespace-pre-wrap">{request.description}</p>

      {moves.length > 0 && (
        <div className="mt-6 flex flex-wrap items-start gap-2">
          {moves.map((to) => (
            <ActionForm
              key={to}
              action={transitionAction}
              submitLabel={moveLabels[to] ?? label(to)}
              secondary={to === "CANCELLED"}
            >
              <input type="hidden" name="requestId" value={request.id} />
              <input type="hidden" name="to" value={to} />
            </ActionForm>
          ))}
        </div>
      )}

      {canAssign && (
        <ActionForm
          action={assignPartnerAction}
          submitLabel="Assign"
          secondary
          className="mt-4 flex flex-col gap-3"
        >
          <input type="hidden" name="requestId" value={request.id} />
          <label className={styles.label}>
            Service partner
            <select
              key={request.partnerId}
              name="partnerId"
              defaultValue={request.partnerId ?? ""}
              required
              className={styles.input}
            >
              <option value="" disabled>
                Choose a partner
              </option>
              {partners.map(({ user }) => (
                <option key={user.id} value={user.id}>
                  {user.name ?? user.email}
                </option>
              ))}
            </select>
          </label>
        </ActionForm>
      )}

      <Quotes
        requestId={request.id}
        quotes={request.quotes}
        canQuote={
          actor.role === "PARTNER" &&
          request.status === "TRIAGED" &&
          request.partnerId === actor.userId
        }
        canDecide={isStaff(actor.role) && request.status === "QUOTED"}
      />

      <Visit requestId={request.id} visit={request.visit} canBook={canBook} slots={freeSlots} />

      {request.invoices.map((invoice) => (
        <Invoice key={invoice.id} invoice={invoice} canPay={isStaff(actor.role)} />
      ))}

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
