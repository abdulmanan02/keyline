import type { Prisma } from "@prisma/client";

import { enqueue } from "@/server/jobs/queue";

export const NOTIFICATION_KINDS = [
  "request_created",
  "quote_approved",
  "visit_booked",
  "sla_breached",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** `id` is the request, or the quote for "quote_approved". Each event is announced once. */
export function notify(tx: Prisma.TransactionClient, kind: NotificationKind, id: string) {
  return enqueue(tx, "notify", { kind, id }, { dedupeKey: `notify:${kind}:${id}` });
}
