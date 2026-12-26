import type { Env } from "../../env";

/** Connection settings for the mail server, used for sign-in links and notifications alike. */
export function smtpOptions(env: Env) {
  return {
    host: env.EMAIL_SERVER_HOST,
    port: env.EMAIL_SERVER_PORT,
    // 465 is encrypted from the first byte; other ports upgrade with STARTTLS when offered.
    secure: env.EMAIL_SERVER_PORT === 465,
    ...(env.EMAIL_SERVER_USER && {
      auth: { user: env.EMAIL_SERVER_USER, pass: env.EMAIL_SERVER_PASSWORD },
    }),
  };
}
