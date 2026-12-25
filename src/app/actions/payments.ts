"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseEnv } from "@/env";
import { runAction, type ActionState } from "@/lib/action";
import { getActionContext } from "@/lib/context";
import { db } from "@/lib/db";
import { createPaymentGateway } from "@/lib/payments/gateway";
import { STAFF_ROLES } from "@/lib/roles";
import { ensurePaymentIntent } from "@/server/payments";

const invoiceInput = z.object({ invoiceId: z.string().min(1), requestId: z.string().min(1) });

export async function startPaymentAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const { invoiceId, requestId } = invoiceInput.parse(Object.fromEntries(formData));
    const gateway = createPaymentGateway(parseEnv(process.env));
    await ensurePaymentIntent((run) => db.$withRls(actor, run), actor, gateway, invoiceId);
    revalidatePath(`/requests/${requestId}`);
  });
}
