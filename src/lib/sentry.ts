import * as Sentry from "@sentry/nextjs";

/**
 * Errors only, and nothing about people: requests here carry addresses, descriptions of homes and
 * chat messages. The SDK collects most of these unless told not to.
 */
export const sentryOptions = {
  // Without a DSN the SDK does nothing at all.
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    frameContextLines: 5,
  },
} satisfies Sentry.BrowserOptions;

/**
 * Report an error and wait, briefly, for it to go: a serverless function may be stopped as soon as
 * it has replied. Does nothing without a DSN.
 */
export async function report(error: unknown, tags: Record<string, string | null>) {
  Sentry.captureException(error, { tags });
  await Sentry.flush(2000);
}
