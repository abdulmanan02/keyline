import type { BrowserOptions } from "@sentry/nextjs";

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
} satisfies BrowserOptions;
