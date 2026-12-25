"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runAction, type ActionState } from "@/lib/action";
import { getActionContext } from "@/lib/context";
import { db } from "@/lib/db";
import type { Actor } from "@/lib/roles";
import { runJobsSoon } from "@/server/jobs/run";
import { addSlot, bookingInput, bookVisit, removeSlot, slotInput } from "@/server/visits";

export async function addSlotAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(["PARTNER"]);
    const input = slotInput.parse(Object.fromEntries(formData));
    await db.$withRls(actor, (tx) => addSlot(tx, actor, input));
    revalidatePath("/availability");
  });
}

export async function removeSlotAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(["PARTNER"]);
    const { slotId } = z.object({ slotId: z.string().min(1) }).parse(Object.fromEntries(formData));
    await db.$withRls(actor, (tx) => removeSlot(tx, actor, slotId));
    revalidatePath("/availability");
  });
}

const CAN_BOOK: readonly Actor["role"][] = ["OWNER", "MANAGER", "TENANT"];

export async function bookVisitAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(CAN_BOOK);
    const input = bookingInput.parse(Object.fromEntries(formData));
    await db.$withRls(actor, (tx) => bookVisit(tx, actor, input));
    runJobsSoon();
    revalidatePath(`/requests/${input.requestId}`);
  });
}
