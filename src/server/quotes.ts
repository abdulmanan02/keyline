import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { DomainError } from "@/lib/errors";
import { parseAmount } from "@/lib/money";
import type { Actor } from "@/lib/roles";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/enqueue";
import { createInvoice } from "@/server/payments";
import { findRequest, transitionRequest } from "@/server/requests";

type Tx = Prisma.TransactionClient;

export const quoteInput = z.object({
  requestId: z.string().min(1),
  amount: z.string().transform((value, ctx) => {
    const pence = parseAmount(value);
    if (pence === null) {
      ctx.addIssue({ code: "custom", message: "Enter an amount such as 120 or 120.50" });
      return z.NEVER;
    }
    return pence;
  }),
  note: z.string().trim().max(1000, "Note is too long").optional(),
});

export const decisionInput = z.object({
  quoteId: z.string().min(1),
  decision: z.enum(["approve", "reject"]),
});

export async function submitQuote(
  tx: Tx,
  actor: Actor,
  { requestId, amount, note }: z.output<typeof quoteInput>,
) {
  const request = await findRequest(tx, actor, requestId);
  if (actor.role !== "PARTNER" || request.partnerId !== actor.userId) {
    throw new DomainError("Only the assigned partner can quote");
  }
  if (request.status !== "TRIAGED") {
    throw new DomainError("This request is not waiting for a quote");
  }

  const quote = await tx.quote.create({
    data: {
      organizationId: actor.organizationId,
      requestId,
      partnerId: actor.userId,
      amount,
      note: note || null,
    },
  });
  await audit(tx, actor, {
    action: "quote.submitted",
    entityType: "quote",
    entityId: quote.id,
    after: { requestId, amount, currency: quote.currency, status: quote.status },
  });
  await transitionRequest(tx, actor, requestId, "QUOTED", "quote");
  return quote;
}

export async function decideQuote(
  tx: Tx,
  actor: Actor,
  { quoteId, decision }: z.infer<typeof decisionInput>,
) {
  const quote = await tx.quote.findFirst({
    where: { id: quoteId, organizationId: actor.organizationId },
  });
  if (!quote) throw new DomainError("Quote not found");

  const approved = decision === "approve";
  const { count } = await tx.quote.updateMany({
    where: { id: quoteId, status: "PENDING" },
    data: {
      status: approved ? "APPROVED" : "REJECTED",
      decidedById: actor.userId,
      decidedAt: new Date(),
    },
  });
  if (count === 0) throw new DomainError("This quote has already been decided");

  await audit(tx, actor, {
    action: approved ? "quote.approved" : "quote.rejected",
    entityType: "quote",
    entityId: quoteId,
    before: { status: "PENDING" },
    after: { status: approved ? "APPROVED" : "REJECTED" },
  });

  // Fails, and rolls the decision back, if the request has since been cancelled.
  const to = approved ? "APPROVED" : "TRIAGED";
  await transitionRequest(tx, actor, quote.requestId, to, "quote");
  if (approved) {
    await createInvoice(tx, actor, quote);
    await notify(tx, "quote_approved", quote.id);
  }
  return quote;
}
