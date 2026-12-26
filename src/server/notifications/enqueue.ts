import type { Prisma } from "@prisma/client";

import { enqueueAll } from "@/server/jobs/queue";

export const NOTIFICATION_KINDS = [
  "request_created",
  "quote_approved",
  "visit_booked",
  "sla_breached",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Each id is a request, or the quote for "quote_approved". Each event is announced once. */
export function notify(tx: Prisma.TransactionClient, kind: NotificationKind, ...ids: string[]) {
  return enqueueAll(
    tx,
    "notify",
    ids.map((id) => ({ payload: { kind, id }, dedupeKey: `notify:${kind}:${id}` })),
  );
}
