import { createDigestHandlers } from "@/server/digest";
import type { JobHandlers } from "@/server/jobs/queue";
import { createNotificationHandlers, type NotificationDeps } from "@/server/notifications/handlers";
import { processStripeEvent } from "@/server/payment-events";

/** Every job type the application enqueues, and what runs it. */
export function createJobHandlers(deps: NotificationDeps): JobHandlers {
  return {
    "stripe.payment_event": (payload) => processStripeEvent(deps.db, payload),
    ...createNotificationHandlers(deps),
    ...createDigestHandlers(deps),
  };
}
