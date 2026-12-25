import { createTransport } from "nodemailer";
import { Resend } from "resend";

import type { Env } from "../../env";

export type Attachment = { filename: string; contentType: string; content: string };

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: Attachment[];
};

/** `key` identifies the message, so a provider that supports it will not send it twice. */
export type Mailer = { send(email: Email, key: string): Promise<void> };

export function createSmtpMailer(host: string, port: number, from: string): Mailer {
  const transport = createTransport({ host, port });
  return {
    async send(email) {
      await transport.sendMail({ from, ...email });
    },
  };
}

export function createResendMailer(apiKey: string, from: string): Mailer {
  const resend = new Resend(apiKey);
  return {
    async send(email, key) {
      // Resend reports failures in the result instead of throwing.
      const attachments = email.attachments?.map((file) => ({
        ...file,
        content: Buffer.from(file.content).toString("base64"),
      }));
      const { error } = await resend.emails.send(
        { from, ...email, attachments },
        { idempotencyKey: key },
      );
      if (error) throw new Error(`Resend: ${error.message}`);
    },
  };
}

/** Resend when a key is set, otherwise plain SMTP (Mailpit locally). */
export function createMailer(env: Env): Mailer {
  return env.RESEND_API_KEY
    ? createResendMailer(env.RESEND_API_KEY, env.EMAIL_FROM)
    : createSmtpMailer(env.EMAIL_SERVER_HOST, env.EMAIL_SERVER_PORT, env.EMAIL_FROM);
}
