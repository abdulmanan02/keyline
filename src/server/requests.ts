import { Priority, RequestCategory, type Prisma } from "@prisma/client";
import { z } from "zod";

import { DomainError } from "@/lib/errors";
import type { Actor } from "@/lib/roles";
import { slaDueDate } from "@/lib/sla";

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
  return request;
}

export const commentInput = z.object({
  requestId: z.string().min(1),
  body: z.string().trim().min(1, "Write a comment first").max(2000, "Comment is too long"),
});

async function findRequest(tx: Tx, actor: Actor, requestId: string) {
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
