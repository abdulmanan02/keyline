import pino, { type Logger } from "pino";

import { REQUEST_ID_HEADER } from "./request-id";

/**
 * One JSON object per line on stdout, for the host to collect. Request bodies and headers are never
 * logged; the redaction list is a second line of defence.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "test" ? "silent" : "info"),
  base: { app: "keyline" },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: ["password", "token", "secret", "authorization", "cookie", "email", "phone"].flatMap(
      (key) => [key, `*.${key}`],
    ),
    censor: "[redacted]",
  },
});

/** A logger that stamps every line with the request it belongs to. */
export function requestLogger(headers: Headers): Logger {
  return logger.child({ requestId: headers.get(REQUEST_ID_HEADER) ?? undefined });
}
