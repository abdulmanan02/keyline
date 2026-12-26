import * as Sentry from "@sentry/nextjs";
import type { Logger } from "pino";

import { requestLogger } from "@/lib/logger";
import { REQUEST_ID_HEADER } from "@/lib/request-id";

/**
 * Wrap a route handler: one log line per request, and an unexpected error becomes a logged 500 that
 * tells the caller nothing but the request id.
 */
export function withLogging<Context>(
  route: string,
  handler: (request: Request, context: Context, log: Logger) => Promise<Response>,
) {
  return async (request: Request, context: Context) => {
    const log = requestLogger(request.headers).child({ route, method: request.method });
    const started = performance.now();
    const done = (status: number) => ({ status, ms: Math.round(performance.now() - started) });
    try {
      const response = await handler(request, context, log);
      log.info(done(response.status), "request");
      return response;
    } catch (error) {
      log.error({ ...done(500), err: error }, "request failed");
      Sentry.captureException(error, {
        tags: { route, requestId: request.headers.get(REQUEST_ID_HEADER) },
      });
      return Response.json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}
