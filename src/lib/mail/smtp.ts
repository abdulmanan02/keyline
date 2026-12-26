import type { Env } from "../../env";

/** Connection settings for the mail server, used for sign-in links and notifications alike. */
export function smtpOptions(env: Env) {
  return {
    host: env.EMAIL_SERVER_HOST,
    port: env.EMAIL_SERVER_PORT,
    // 465 is encrypted from the first byte; other ports upgrade with STARTTLS when offered.
    secure: env.EMAIL_SERVER_PORT === 465,
    // Give up on a server that has gone quiet. Left alone this takes ten minutes, by when the job
    // sending the email would have been taken for dead and started again.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    ...(env.EMAIL_SERVER_USER && {
      auth: { user: env.EMAIL_SERVER_USER, pass: env.EMAIL_SERVER_PASSWORD },
    }),
  };
}
