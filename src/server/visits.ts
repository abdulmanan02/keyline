import { Prisma } from "@prisma/client";
import { z } from "zod";

import { DomainError } from "@/lib/errors";
import { canTransition } from "@/lib/request-status";
import type { Actor } from "@/lib/roles";
import { zonedToUtc } from "@/lib/time";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/enqueue";
import { findRequest, transitionRequest } from "@/server/requests";

type Tx = Prisma.TransactionClient;

export const slotInput = z.object({
  start: z.string().transform((value, ctx) => {
    const date = zonedToUtc(value);
    if (!date) {
      ctx.addIssue({ code: "custom", message: "Choose a date and time" });
      return z.NEVER;
    }
    return date;
  }),
  minutes: z.coerce.number().int().min(30).max(480),
});

export async function addSlot(
  tx: Tx,
  actor: Actor,
  { start, minutes }: z.output<typeof slotInput>,
) {
  if (actor.role !== "PARTNER") throw new DomainError("Only partners offer visit times");
  if (start <= new Date()) throw new DomainError("Choose a time in the future");

  return tx.visitSlot
    .create({
      data: {
        organizationId: actor.organizationId,
        partnerId: actor.userId,
        startsAt: start,
        endsAt: new Date(start.getTime() + minutes * 60_000),
      },
    })
    .catch((error: unknown) => {
      if (error instanceof Error && error.message.includes("VisitSlot_no_overlap")) {
        throw new DomainError("That overlaps a time you have already offered");
      }
      throw error;
    });
}

export async function removeSlot(tx: Tx, actor: Actor, slotId: string) {
  const { count } = await tx.visitSlot.deleteMany({
    where: { id: slotId, partnerId: actor.userId, requestId: null },
  });
  if (count === 0) throw new DomainError("Only an unbooked time of yours can be removed");
}

/** A time still open for booking. Listing, confirming and booking all use this one rule. */
const freeSlot = (actor: Actor, partnerId: string) => ({
  organizationId: actor.organizationId,
  partnerId,
  requestId: null,
  startsAt: { gt: new Date() },
});

export function findFreeSlot(tx: Tx, actor: Actor, partnerId: string, slotId: string) {
  return tx.visitSlot.findFirst({ where: { id: slotId, ...freeSlot(actor, partnerId) } });
}

/** The future times the assigned partner is still free. */
export async function listFreeSlots(tx: Tx, actor: Actor, requestId: string) {
  const request = await findRequest(tx, actor, requestId);
  if (!request.partnerId) return [];
  return tx.visitSlot.findMany({
    where: freeSlot(actor, request.partnerId),
    orderBy: { startsAt: "asc" },
    take: 20,
  });
}

export const bookingInput = z.object({
  requestId: z.string().min(1),
  slotId: z.string().min(1),
});

export async function bookVisit(
  tx: Tx,
  actor: Actor,
  { requestId, slotId }: z.infer<typeof bookingInput>,
) {
  const request = await findRequest(tx, actor, requestId);
  const allowed = canTransition(actor.role, request.status, "SCHEDULED", "booking");
  if (!allowed || !request.partnerId) {
    throw new DomainError("A visit cannot be booked for this request right now");
  }

  // Only an unbooked slot matches, so of two people booking it at once just one gets it. The unique
  // index on requestId stops one request taking two.
  const { count } = await tx.visitSlot
    .updateMany({
      where: { id: slotId, ...freeSlot(actor, request.partnerId) },
      data: { requestId, bookedAt: new Date() },
    })
    .catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new DomainError("This request already has a visit booked");
      }
      throw error;
    });
  if (count === 0) throw new DomainError("That time is no longer available");

  await transitionRequest(tx, actor, requestId, "SCHEDULED", "booking");
  const slot = await tx.visitSlot.findUniqueOrThrow({ where: { id: slotId } });
  await audit(tx, actor, {
    action: "visit.booked",
    entityType: "visit",
    entityId: slotId,
    after: { requestId, startsAt: slot.startsAt.toISOString() },
  });
  await notify(tx, "visit_booked", requestId);
  return slot;
}
