import type { PrismaClient } from "@prisma/client";
import { createElement } from "react";
import { render, toPlainText } from "react-email";
import { z } from "zod";

import { NotificationEmail } from "@/emails/notification";
import { STAFF_ROLES } from "@/lib/roles";
import { APP_TIME_ZONE, zonedToUtc } from "@/lib/time";
import { enqueueAll, type JobHandlers } from "@/server/jobs/queue";
import type { NotificationDeps } from "@/server/notifications/handlers";

/** "2030-01-10": the calendar date in the UK at this instant. */
export const ukDate = (instant: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(instant);

async function countWork(db: PrismaClient, organizationId: string, now: Date) {
  const date = ukDate(now);
  const startOfDay = zonedToUtc(`${date}T00:00`)!;
  // 36 hours on is always the next calendar day, whatever the clocks do.
  const nextDate = ukDate(new Date(startOfDay.getTime() + 36 * 60 * 60 * 1000));
  const endOfDay = zonedToUtc(`${nextDate}T00:00`)!;
  const requests = (where: object) =>
    db.maintenanceRequest.count({ where: { organizationId, ...where } });

  const [toTriage, toDecide, overdue, visits] = await Promise.all([
    requests({ status: "NEW" }),
    requests({ status: "QUOTED" }),
    requests({ status: { notIn: ["DONE", "CANCELLED"] }, slaDueAt: { lt: now } }),
    db.visitSlot.count({
      where: {
        organizationId,
        requestId: { not: null },
        startsAt: { gte: startOfDay, lt: endOfDay },
      },
    }),
  ]);
  return [
    { count: toTriage, label: "New requests to triage" },
    { count: toDecide, label: "Quotes waiting for a decision" },
    { count: overdue, label: "Overdue requests" },
    { count: visits, label: "Visits today" },
  ].filter((line) => line.count > 0);
}

/** One digest per manager per day, and none for an organization with nothing to report. */
export async function queueDailyDigests(db: PrismaClient, now = new Date()) {
  const date = ukDate(now);
  const staff = await db.membership.findMany({ where: { role: { in: [...STAFF_ROLES] } } });
  const busy = new Set<string>();
  for (const organizationId of new Set(staff.map((member) => member.organizationId))) {
    if ((await countWork(db, organizationId, now)).length > 0) busy.add(organizationId);
  }

  const digests = staff
    .filter(({ organizationId }) => busy.has(organizationId))
    .map(({ organizationId, userId }) => ({
      payload: { organizationId, userId },
      dedupeKey: `digest:${organizationId}:${userId}:${date}`,
    }));
  await enqueueAll(db, "digest.send", digests);
  return digests.length;
}

const digestPayload = z.object({ organizationId: z.string(), userId: z.string() });

export function createDigestHandlers({ db, mailer, appUrl }: NotificationDeps): JobHandlers {
  return {
    async "digest.send"(payload) {
      const { organizationId, userId } = digestPayload.parse(payload);
      const now = new Date();
      // Counted at send time, so a retried digest is not out of date.
      const lines = await countWork(db, organizationId, now);
      if (lines.length === 0) return;

      const { name } = await db.organization.findUniqueOrThrow({ where: { id: organizationId } });
      const { email } = await db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true },
      });
      const html = await render(
        createElement(NotificationEmail, {
          heading: "Today's maintenance summary",
          lines: lines.map((line) => `${line.label}: ${line.count}`),
          actionUrl: new URL("/triage", appUrl).toString(),
          actionLabel: "Open triage",
          organizationName: name,
        }),
      );
      await mailer.send(
        { to: email, subject: `Daily summary for ${name}`, html, text: toPlainText(html) },
        `digest:${organizationId}:${userId}:${ukDate(now)}`,
      );
    },
  };
}
