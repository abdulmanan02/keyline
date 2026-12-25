import type { PrismaClient } from "@prisma/client";
import { createElement } from "react";
import { render, toPlainText } from "react-email";
import { z } from "zod";

import { NotificationEmail } from "@/emails/notification";
import type { Mailer } from "@/lib/mail/mailer";
import { enqueue, type JobHandlers } from "@/server/jobs/queue";
import { describeNotification } from "@/server/notifications/content";
import { NOTIFICATION_KINDS } from "@/server/notifications/enqueue";

const notifyPayload = z.object({ kind: z.enum(NOTIFICATION_KINDS), id: z.string() });
const emailPayload = notifyPayload.extend({ userId: z.string() });

export type NotificationDeps = { db: PrismaClient; mailer: Mailer; appUrl: string };

export function createNotificationHandlers({ db, mailer, appUrl }: NotificationDeps): JobHandlers {
  return {
    // One job per recipient, so a failure for one person does not email the others again.
    async notify(payload) {
      const { kind, id } = notifyPayload.parse(payload);
      const { recipientIds } = await describeNotification(db, kind, id);
      await db.$transaction(async (tx) => {
        for (const userId of recipientIds) {
          await enqueue(
            tx,
            "email.send",
            { kind, id, userId },
            { dedupeKey: `email:${kind}:${id}:${userId}` },
          );
        }
      });
    },

    async "email.send"(payload) {
      const { kind, id, userId } = emailPayload.parse(payload);
      const { subject, props, requestId, attachments } = await describeNotification(db, kind, id);
      const { email } = await db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true },
      });
      const html = await render(
        createElement(NotificationEmail, {
          ...props,
          actionUrl: new URL(`/requests/${requestId}`, appUrl).toString(),
        }),
      );
      await mailer.send(
        { to: email, subject, html, text: toPlainText(html), attachments },
        `${kind}:${id}:${userId}`,
      );
    },
  };
}
