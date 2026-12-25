"use server";

import { revalidatePath } from "next/cache";

import { runAction, type ActionState } from "@/lib/action";
import { getActionContext } from "@/lib/context";
import { db } from "@/lib/db";
import { STAFF_ROLES } from "@/lib/roles";
import { decideQuote, decisionInput, quoteInput, submitQuote } from "@/server/quotes";

export async function submitQuoteAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(["PARTNER"]);
    const input = quoteInput.parse(Object.fromEntries(formData));
    await db.$withRls(actor, (tx) => submitQuote(tx, actor, input));
    revalidatePath(`/requests/${input.requestId}`);
  });
}

export async function decideQuoteAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const input = decisionInput.parse(Object.fromEntries(formData));
    const quote = await db.$withRls(actor, (tx) => decideQuote(tx, actor, input));
    revalidatePath(`/requests/${quote.requestId}`);
  });
}
