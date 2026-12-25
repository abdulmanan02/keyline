import { Prisma } from "@prisma/client";
import { z } from "zod";

import { DomainError } from "@/lib/errors";
import type { Actor } from "@/lib/roles";

const text = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

export const propertyInput = z.object({
  name: text("Name", 100),
  addressLine: text("Address", 200),
  city: text("City", 100),
  postcode: text("Postcode", 12),
});

export const unitInput = z.object({ label: text("Label", 40) });

type Tx = Prisma.TransactionClient;

export function createProperty(tx: Tx, actor: Actor, input: z.infer<typeof propertyInput>) {
  return tx.property.create({ data: { ...input, organizationId: actor.organizationId } });
}

export async function updateProperty(
  tx: Tx,
  actor: Actor,
  propertyId: string,
  input: z.infer<typeof propertyInput>,
) {
  const { count } = await tx.property.updateMany({
    where: { id: propertyId, organizationId: actor.organizationId },
    data: input,
  });
  if (count === 0) throw new DomainError("Property not found");
}

export async function createUnit(
  tx: Tx,
  actor: Actor,
  propertyId: string,
  input: z.infer<typeof unitInput>,
) {
  const { organizationId } = actor;
  const property = await tx.property.findFirst({ where: { id: propertyId, organizationId } });
  if (!property) throw new DomainError("Property not found");

  try {
    return await tx.unit.create({ data: { ...input, propertyId, organizationId } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new DomainError("That property already has a unit with this label");
    }
    throw error;
  }
}

/** Deleting a unit would take its history with it, so only an unused unit can be removed. */
export async function deleteUnit(tx: Tx, actor: Actor, unitId: string) {
  const unit = await tx.unit.findFirst({
    where: { id: unitId, organizationId: actor.organizationId },
    include: { _count: { select: { leases: true, requests: true } } },
  });
  if (!unit) throw new DomainError("Unit not found");
  if (unit._count.leases > 0 || unit._count.requests > 0) {
    throw new DomainError("This unit has leases or requests, so it cannot be removed");
  }
  await tx.unit.delete({ where: { id: unit.id } });
}
