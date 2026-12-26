import { Priority, RequestCategory, RequestStatus, type Prisma } from "@prisma/client";
import { z } from "zod";

import { decodeCursor, encodeCursor } from "@/lib/cursor";
import { DomainError } from "@/lib/errors";
import { idSchema } from "@/lib/ids";
import { canTransition, type Via } from "@/lib/request-status";
import { isStaff, type Actor } from "@/lib/roles";
import { slaDueDate } from "@/lib/sla";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/enqueue";

type Tx = Prisma.TransactionClient;

export const newRequestInput = z.object({
  unitId: z.string().min(1, "Choose a unit"),
  title: z.string().trim().min(1, "Title is required").max(120, "Title is too long"),
  description: z
    .string()
    .trim()
    .min(1, "Description is required")
    .max(4000, "Description is too long"),
  category: z.enum(RequestCategory),
  priority: z.enum(Priority).default("MEDIUM"),
});

export type Attachment = { key: string; contentType: string; size: number };

/** Units the actor may raise a request for: tenants only those they currently lease. */
export function listUnitsForNewRequest(tx: Tx, actor: Actor) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const currentLease: Prisma.LeaseWhereInput = {
    tenantId: actor.userId,
    startDate: { lte: today },
    OR: [{ endDate: null }, { endDate: { gte: today } }],
  };

  return tx.unit.findMany({
    where: {
      organizationId: actor.organizationId,
      ...(actor.role === "TENANT" ? { leases: { some: currentLease } } : {}),
    },
    include: { property: { select: { name: true } } },
    orderBy: [{ property: { name: "asc" } }, { label: "asc" }],
  });
}

export async function createRequest(
  tx: Tx,
  actor: Actor,
  input: z.infer<typeof newRequestInput>,
  attachments: Attachment[],
  externalRef?: string,
) {
  const units = await listUnitsForNewRequest(tx, actor);
  if (!units.some((unit) => unit.id === input.unitId)) {
    throw new DomainError("You cannot raise a request for that unit");
  }

  const { organizationId, userId } = actor;
  const now = new Date();
  const request = await tx.maintenanceRequest.create({
    data: {
      ...input,
      externalRef,
      organizationId,
      createdById: userId,
      slaDueAt: slaDueDate(input.priority, now),
    },
  });
  await tx.requestEvent.create({
    data: {
      organizationId,
      requestId: request.id,
      actorId: userId,
      type: "STATUS_CHANGE",
      toStatus: "NEW",
    },
  });
  await audit(tx, actor, {
    action: "request.created",
    entityType: "request",
    entityId: request.id,
    after: { status: "NEW", title: request.title, priority: request.priority },
  });
  for (const attachment of attachments) {
    await tx.requestEvent.create({
      data: {
        organizationId,
        requestId: request.id,
        actorId: userId,
        type: "ATTACHMENT",
        attachmentKey: attachment.key,
        attachmentType: attachment.contentType,
        attachmentSize: attachment.size,
      },
    });
  }
  await notify(tx, "request_created", request.id);
  return request;
}

export const commentInput = z.object({
  requestId: z.string().min(1),
  body: z.string().trim().min(1, "Write a comment first").max(2000, "Comment is too long"),
});

export async function findRequest(tx: Tx, actor: Actor, requestId: string) {
  const request = await tx.maintenanceRequest.findFirst({
    where: { id: requestId, organizationId: actor.organizationId },
  });
  if (!request) throw new DomainError("Request not found");
  return request;
}

export async function addComment(
  tx: Tx,
  actor: Actor,
  { requestId, body }: z.infer<typeof commentInput>,
) {
  await findRequest(tx, actor, requestId);
  await tx.requestEvent.create({
    data: {
      organizationId: actor.organizationId,
      requestId,
      actorId: actor.userId,
      type: "COMMENT",
      body,
    },
  });
}

export const transitionInput = z.object({
  requestId: z.string().min(1),
  to: z.enum(RequestStatus),
});

/** The only way a request's status changes. `via` is chosen by the caller's code, never by input. */
export async function transitionRequest(
  tx: Tx,
  actor: Actor,
  requestId: string,
  to: RequestStatus,
  via: Via = "manual",
) {
  const request = await findRequest(tx, actor, requestId);
  const from = request.status;
  if (!canTransition(actor.role, from, to, via)) {
    throw new DomainError("That status change is not allowed");
  }

  // Match on the old status too, so two people acting at once cannot both succeed.
  const { count } = await tx.maintenanceRequest.updateMany({
    where: { id: requestId, status: from },
    data: { status: to },
  });
  if (count === 0)
    throw new DomainError("Someone else just changed this request. Reload the page.");

  if (to === "CANCELLED" && isStaff(actor.role)) {
    await tx.visitSlot.updateMany({
      where: { requestId },
      data: { requestId: null, bookedAt: null },
    });
    await voidOpenInvoices(tx, actor, requestId);
  }

  await tx.requestEvent.create({
    data: {
      organizationId: actor.organizationId,
      requestId,
      actorId: actor.userId,
      type: "STATUS_CHANGE",
      fromStatus: from,
      toStatus: to,
    },
  });
  await audit(tx, actor, {
    action: "request.status_changed",
    entityType: "request",
    entityId: requestId,
    before: { status: from },
    after: { status: to },
  });
}

/** Cancelled work is not charged for. A paid invoice stays: refunds are not handled here. */
async function voidOpenInvoices(tx: Tx, actor: Actor, requestId: string) {
  const voided = await tx.invoice.updateManyAndReturn({
    where: { requestId, status: "OPEN" },
    data: { status: "VOID" },
    select: { id: true },
  });
  for (const { id } of voided) {
    await audit(tx, actor, {
      action: "invoice.voided",
      entityType: "invoice",
      entityId: id,
      before: { status: "OPEN" },
      after: { status: "VOID" },
    });
  }
}

export const assignInput = z.object({
  requestId: z.string().min(1),
  partnerId: z.string().min(1, "Choose a partner"),
});

export function listPartners(tx: Tx, actor: Actor) {
  return tx.membership.findMany({
    where: { organizationId: actor.organizationId, role: "PARTNER" },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { user: { email: "asc" } },
  });
}

export async function assignPartner(
  tx: Tx,
  actor: Actor,
  { requestId, partnerId }: z.infer<typeof assignInput>,
) {
  if (!isStaff(actor.role)) throw new DomainError("Only managers can assign a partner");
  const request = await findRequest(tx, actor, requestId);
  const partners = await listPartners(tx, actor);
  const partner = partners.find((p) => p.userId === partnerId);
  if (!partner) throw new DomainError("That person is not a partner here");

  // Checked as part of the update, in case a quote is going in at this moment.
  const { count } = await tx.maintenanceRequest.updateMany({
    where: { id: requestId, status: { in: ["NEW", "TRIAGED"] } },
    data: { partnerId },
  });
  if (count === 0) throw new DomainError("The partner cannot be changed once a quote is in");
  await audit(tx, actor, {
    action: "request.partner_assigned",
    entityType: "request",
    entityId: requestId,
    before: { partnerId: request.partnerId },
    after: { partnerId },
  });
  await tx.requestEvent.create({
    data: {
      organizationId: actor.organizationId,
      requestId,
      actorId: actor.userId,
      type: "COMMENT",
      body: `Assigned to ${partner.user.name ?? partner.user.email}`,
    },
  });
}

// Values come from the URL, so anything unrecognised is ignored rather than reported.
export const listParams = z.object({
  status: z.enum(RequestStatus).optional().catch(undefined),
  priority: z.enum(Priority).optional().catch(undefined),
  category: z.enum(RequestCategory).optional().catch(undefined),
  propertyId: idSchema.optional().catch(undefined),
  cursor: z.string().optional().catch(undefined),
});

export const PAGE_SIZE = 20;

/** The requests this person may see, newest first, one page at a time. */
export async function listRequests(
  tx: Tx,
  actor: Actor,
  { status, priority, category, propertyId, cursor }: z.infer<typeof listParams>,
  pageSize = PAGE_SIZE,
) {
  const after = decodeCursor(cursor);
  const rows = await tx.maintenanceRequest.findMany({
    where: {
      organizationId: actor.organizationId,
      status,
      priority,
      category,
      unit: propertyId ? { propertyId } : undefined,
      // "Older than the cursor". The first condition lets the index skip straight to the page.
      ...(after
        ? {
            createdAt: { lte: after.createdAt },
            OR: [{ createdAt: { lt: after.createdAt } }, { id: { lt: after.id } }],
          }
        : {}),
    },
    include: {
      unit: { include: { property: { select: { name: true } } } },
      partner: { select: { name: true, email: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    // One extra row shows whether there is another page.
    take: pageSize + 1,
  });

  const requests = rows.slice(0, pageSize);
  const last = requests.at(-1);
  return { requests, nextCursor: rows.length > pageSize && last ? encodeCursor(last) : null };
}
