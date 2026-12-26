import { testDatabaseUrls } from "../test/database-urls";

export const APP_URL = "http://localhost:3000";
export const MAIL_URL = "http://localhost:8025";

/**
 * The application's settings for a browser run: its own database, and every outside service switched
 * off, so a developer's real keys are never used.
 */
export function e2eEnv() {
  const { appUrl, workerUrl, ownerUrl } = testDatabaseUrls("_e2e");
  return {
    APP_URL,
    DATABASE_URL: appUrl,
    WORKER_DATABASE_URL: workerUrl,
    DIRECT_DATABASE_URL: ownerUrl,
    // Needed when self hosting: Auth.js otherwise trusts only platforms it recognises.
    AUTH_TRUST_HOST: "true",
    AUTH_GITHUB_ID: "",
    AUTH_GITHUB_SECRET: "",
    ASSISTANT_PROVIDER: "demo",
    ANTHROPIC_API_KEY: "",
    STRIPE_SECRET_KEY: "",
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "",
    RESEND_API_KEY: "",
    NEXT_PUBLIC_SENTRY_DSN: "",
    DEMO_LOGINS: "true",
  };
}
