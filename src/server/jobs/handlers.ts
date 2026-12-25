import type { PrismaClient } from "@prisma/client";

import type { JobHandlers } from "@/server/jobs/queue";
import { processStripeEvent } from "@/server/payment-events";

/** Every job type the application enqueues, and what runs it. */
export function createJobHandlers(db: PrismaClient): JobHandlers {
  return {
    "stripe.payment_event": (payload) => processStripeEvent(db, payload),
  };
}
