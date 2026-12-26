import type { PrismaClient } from "@prisma/client";

import type { NotificationProps } from "@/emails/notification";
import { buildCalendarFile } from "@/lib/ics";
import { formatDateTime, label } from "@/lib/labels";
import type { Attachment } from "@/lib/mail/mailer";
import { formatMoney } from "@/lib/money";
import { STAFF_ROLES } from "@/lib/roles";
import type { NotificationKind } from "@/server/notifications/enqueue";

export type Notification = {
  subject: string;
  recipientIds: string[];
  props: Omit<NotificationProps, "actionUrl">;
  requestId: string;
  attachments?: Attachment[];
};

const requestDetails = {
  organization: true,
  unit: { include: { property: true } },
  visit: true,
} as const;

/**
 * What to say and who to say it to, read fresh each time so it is never out of date. Null when there
 * is no longer anything to say.
 */
export async function describeNotification(
  db: PrismaClient,
  kind: NotificationKind,
  id: string,
): Promise<Notification | null> {
  const quote =
    kind === "quote_approved" ? await db.quote.findUniqueOrThrow({ where: { id } }) : null;
  const request = await db.maintenanceRequest.findUniqueOrThrow({
    where: { id: quote?.requestId ?? id },
    include: requestDetails,
  });
  // Cancelled while the email was waiting: the news, and any visit, are off.
  if (request.status === "CANCELLED") return null;
  const { unit, organization } = request;
  const where = `${unit.property.name}, ${unit.label}`;
  const base = { organizationName: organization.name, actionLabel: "Open request" };

  if (quote) {
    return {
      requestId: request.id,
      recipientIds: [quote.partnerId],
      subject: `Quote approved: ${request.title}`,
      props: {
        ...base,
        heading: "Your quote was approved",
        lines: [request.title, where, `Amount: ${formatMoney(quote.amount, quote.currency)}`],
      },
    };
  }

  if (kind === "visit_booked") {
    if (!request.visit) throw new Error(`Request ${request.id} has no visit`);
    return {
      requestId: request.id,
      recipientIds: [...new Set([request.createdById, request.visit.partnerId])],
      subject: `Visit booked: ${request.title}`,
      props: {
        ...base,
        heading: "A visit is booked",
        lines: [request.title, where, formatDateTime(request.visit.startsAt)],
      },
      attachments: [
        {
          filename: "visit.ics",
          contentType: "text/calendar; charset=utf-8; method=PUBLISH",
          content: buildCalendarFile({
            uid: `${request.visit.id}@keyline`,
            start: request.visit.startsAt,
            end: request.visit.endsAt,
            summary: `Maintenance visit: ${request.title}`,
            location: `${unit.label}, ${unit.property.addressLine}, ${unit.property.city} ${unit.property.postcode}`,
            description: request.description,
          }),
        },
      ],
    };
  }

  const staff = await db.membership.findMany({
    where: { organizationId: request.organizationId, role: { in: [...STAFF_ROLES] } },
  });
  const recipientIds = staff.map((membership) => membership.userId);

  if (kind === "sla_breached") {
    return {
      requestId: request.id,
      recipientIds,
      subject: `Overdue: ${request.title}`,
      props: {
        ...base,
        heading: "A request has missed its due time",
        lines: [
          request.title,
          where,
          `${label(request.priority)} priority, ${label(request.status).toLowerCase()}`,
          ...(request.slaDueAt ? [`Was due ${formatDateTime(request.slaDueAt)}`] : []),
        ],
      },
    };
  }

  return {
    requestId: request.id,
    recipientIds,
    subject: `New request: ${request.title}`,
    props: {
      ...base,
      heading: "A new maintenance request",
      lines: [request.title, where, `${label(request.priority)} priority`, request.description],
    },
  };
}
