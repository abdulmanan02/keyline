import { z } from "zod";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

export function isLocal(url: string) {
  // The checks below still run when APP_URL is invalid, and must not throw over it.
  return URL.canParse(url) && ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
}

/** The values in .env.example. Anyone can read them, so they only do for a developer's machine. */
const EXAMPLE_SECRETS = {
  AUTH_SECRET: "replace-with-a-random-string-of-32-characters-or-more",
  CRON_SECRET: "local-cron-secret-change-me",
  STRIPE_WEBHOOK_SECRET: "whsec_local_development_only",
  INBOUND_WEBHOOK_SECRET: "local-inbound-secret-change-me",
};

const storageSchema = z.object({
  APP_URL: z.url(),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(3),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
});

const envSchema = storageSchema
  .extend({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    WORKER_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    STRIPE_WEBHOOK_SECRET: z.string().min(16),
    // Signs inbound messages.
    INBOUND_WEBHOOK_SECRET: z.string().min(16),
    // Sent as a bearer token by whatever calls the cron routes (Vercel Cron does this).
    CRON_SECRET: z.string().min(16),
    AUTH_SECRET: z.string().min(32),
    AUTH_GITHUB_ID: optionalString,
    AUTH_GITHUB_SECRET: optionalString,
    EMAIL_SERVER_HOST: z.string().min(1),
    EMAIL_SERVER_PORT: z.coerce.number().int().positive(),
    EMAIL_FROM: z.string().min(1),
    // A hosted mail server needs these; the local mail catcher does not.
    EMAIL_SERVER_USER: optionalString,
    EMAIL_SERVER_PASSWORD: optionalString,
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
  .superRefine((env, ctx) => {
    if (isLocal(env.APP_URL)) return;
    for (const [name, example] of Object.entries(EXAMPLE_SECRETS)) {
      if (env[name as keyof typeof EXAMPLE_SECRETS] === example) {
        const message = "This is the public example value. Generate a secret of your own";
        ctx.addIssue({ code: "custom", path: [name], message });
      }
    }
  })
  .refine((env) => Boolean(env.EMAIL_SERVER_USER) === Boolean(env.EMAIL_SERVER_PASSWORD), {
    message: "Set both EMAIL_SERVER_USER and EMAIL_SERVER_PASSWORD, or neither",
    path: ["EMAIL_SERVER_PASSWORD"],
  })
  .refine((env) => Boolean(env.AUTH_GITHUB_ID) === Boolean(env.AUTH_GITHUB_SECRET), {
    message: "Set both AUTH_GITHUB_ID and AUTH_GITHUB_SECRET, or neither",
    path: ["AUTH_GITHUB_SECRET"],
  });

export type Env = z.infer<typeof envSchema>;
export type StorageEnv = z.infer<typeof storageSchema>;

type Source = Record<string, string | undefined>;

function parse<T>(schema: z.ZodType<T>, source: Source): T {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export function parseEnv(source: Source): Env {
  // A Vercel preview has a new address each time, so it may leave APP_URL unset.
  const preview = !source.APP_URL && source.VERCEL_ENV === "preview" && source.VERCEL_URL;
  return parse(
    envSchema,
    preview ? { ...source, APP_URL: `https://${source.VERCEL_URL}` } : source,
  );
}

/** Only what setting up a bucket needs, so it can be done before the rest is decided. */
export const parseStorageEnv = (source: Source): StorageEnv => parse(storageSchema, source);
