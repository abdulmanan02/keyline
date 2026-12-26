import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "@/lib/sentry";

export function register() {
  Sentry.init(sentryOptions);
}

/** Errors thrown while rendering pages and running server actions. */
export const onRequestError = Sentry.captureRequestError;
