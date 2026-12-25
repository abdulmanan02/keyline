"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { runAction, type ActionState } from "@/lib/action";
import { getActionContext } from "@/lib/context";
import { db } from "@/lib/db";
import { STAFF_ROLES } from "@/lib/roles";
import {
  createProperty,
  createUnit,
  deleteUnit,
  propertyInput,
  unitInput,
  updateProperty,
} from "@/server/properties";

const propertyId = z.object({ propertyId: z.string().min(1) });
const unitId = z.object({ unitId: z.string().min(1) });

export async function createPropertyAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const input = propertyInput.parse(Object.fromEntries(formData));
    const property = await db.$withRls(actor, (tx) => createProperty(tx, actor, input));
    redirect(`/properties/${property.id}`);
  });
}

export async function updatePropertyAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const data = Object.fromEntries(formData);
    const id = propertyId.parse(data).propertyId;
    const input = propertyInput.parse(data);
    await db.$withRls(actor, (tx) => updateProperty(tx, actor, id, input));
    revalidatePath(`/properties/${id}`);
  });
}

export async function createUnitAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const data = Object.fromEntries(formData);
    const id = propertyId.parse(data).propertyId;
    const input = unitInput.parse(data);
    await db.$withRls(actor, (tx) => createUnit(tx, actor, id, input));
    revalidatePath(`/properties/${id}`);
  });
}

export async function deleteUnitAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const id = unitId.parse(Object.fromEntries(formData)).unitId;
    await db.$withRls(actor, (tx) => deleteUnit(tx, actor, id));
    revalidatePath("/properties", "layout");
  });
}
