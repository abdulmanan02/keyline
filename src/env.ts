import { z } from "zod";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

export function isLocal(url: string) {
  // The checks below still run when APP_URL is invalid, and must not throw over it.
  return URL.canParse(url) && ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
}

const envSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    WORKER_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    STRIPE_WEBHOOK_SECRET: z.string().min(16),
    // Signs inbound messages.
    INBOUND_WEBHOOK_SECRET: z.string().min(16),
    // Sent as a bearer token by whatever calls the cron routes (Vercel Cron does this).
    CRON_SECRET: z.string().min(16),
    APP_URL: z.url(),
    AUTH_SECRET: z.string().min(32),
    AUTH_GITHUB_ID: optionalString,
    AUTH_GITHUB_SECRET: optionalString,
    EMAIL_SERVER_HOST: z.string().min(1),
    EMAIL_SERVER_PORT: z.coerce.number().int().positive(),
    EMAIL_FROM: z.string().min(1),
    // A hosted mail server needs these; the local mail catcher does not.
    EMAIL_SERVER_USER: optionalString,
    EMAIL_SERVER_PASSWORD: optionalString,
    S3_ENDPOINT: z.url(),
    S3_REGION: z.string().min(1),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    // Optional: without it, email goes to EMAIL_SERVER_HOST over SMTP.
    RESEND_API_KEY: optionalString,
    // The assistant uses Claude when a key is set (or ASSISTANT_PROVIDER is "anthropic", to use an
    // `ant auth login` profile). Otherwise, on localhost only, a rule-based demo.
    ANTHROPIC_API_KEY: optionalString,
    ASSISTANT_PROVIDER: z.preprocess(
      (value) => value || undefined,
      z.enum(["anthropic", "demo"]).optional(),
    ),
    ASSISTANT_MODEL: optionalString,
    // Adds password-free sign-in as the seeded demo accounts. For a throwaway demo site only.
    DEMO_LOGINS: z
      .preprocess(emptyToUndefined, z.enum(["true", "false"]).optional())
      .transform((value) => value === "true"),
    // Optional: without it, nothing is sent to Sentry.
    NEXT_PUBLIC_SENTRY_DSN: z.preprocess(emptyToUndefined, z.url().optional()),
    // Test mode only: live keys are rejected on purpose. Leave empty to simulate payments locally.
    STRIPE_SECRET_KEY: optionalString.refine(
      (key) => !key || key.startsWith("sk_test_"),
      "Only Stripe test keys (sk_test_) are allowed",
    ),
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: optionalString.refine(
      (key) => !key || key.startsWith("pk_test_"),
      "Only Stripe test keys (pk_test_) are allowed",
    ),
  })
  .refine(
    (env) => Boolean(env.STRIPE_SECRET_KEY) === Boolean(env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY),
    { message: "Set both Stripe keys, or neither", path: ["NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"] },
  )
  .refine(
    (env) => isLocal(env.APP_URL) || env.STRIPE_WEBHOOK_SECRET !== "whsec_local_development_only",
    { message: "Use a real webhook secret outside localhost", path: ["STRIPE_WEBHOOK_SECRET"] },
  )
  .refine(
    (env) =>
      isLocal(env.APP_URL) || env.INBOUND_WEBHOOK_SECRET !== "local-inbound-secret-change-me",
    { message: "Use a real inbound secret outside localhost", path: ["INBOUND_WEBHOOK_SECRET"] },
  )
  .refine((env) => Boolean(env.EMAIL_SERVER_USER) === Boolean(env.EMAIL_SERVER_PASSWORD), {
    message: "Set both EMAIL_SERVER_USER and EMAIL_SERVER_PASSWORD, or neither",
    path: ["EMAIL_SERVER_PASSWORD"],
  })
  .refine((env) => Boolean(env.AUTH_GITHUB_ID) === Boolean(env.AUTH_GITHUB_SECRET), {
    message: "Set both AUTH_GITHUB_ID and AUTH_GITHUB_SECRET, or neither",
    path: ["AUTH_GITHUB_SECRET"],
  });

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  // A Vercel preview has a new address each time, so it may leave APP_URL unset.
  const preview = !source.APP_URL && source.VERCEL_ENV === "preview" && source.VERCEL_URL;
  const result = envSchema.safeParse(
    preview ? { ...source, APP_URL: `https://${source.VERCEL_URL}` } : source,
  );
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
