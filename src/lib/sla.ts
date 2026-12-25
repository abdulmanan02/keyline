import type { Priority } from "@prisma/client";

const DAYS_TO_RESOLVE: Record<Priority, number> = { URGENT: 1, HIGH: 3, MEDIUM: 7, LOW: 14 };

export function slaDueDate(priority: Priority, from: Date) {
  return new Date(from.getTime() + DAYS_TO_RESOLVE[priority] * 24 * 60 * 60 * 1000);
}
