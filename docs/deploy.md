# Deploying to Vercel

Keyline needs a PostgreSQL 16 database, S3-compatible storage, a mail service and, for payments,
Stripe in test mode. Live Stripe keys are refused on purpose.

These steps have been checked against a local PostgreSQL whose owner is not a superuser, as on a
managed service. They have not yet been run against Vercel or a hosted database.

## 1. Database

Create a PostgreSQL database (Neon fits: its connection string uses plain role names). The owner
needs to be able to create roles and the `btree_gist` extension.

Three connection strings are needed, all for the same database:

| Variable              | Role             | Host                                      |
| --------------------- | ---------------- | ----------------------------------------- |
| `DIRECT_DATABASE_URL` | the owner        | direct                                    |
| `DATABASE_URL`        | `keyline_app`    | pooled, with `?pgbouncer=true` if pooling |
| `WORKER_DATABASE_URL` | `keyline_worker` | pooled, with `?pgbouncer=true` if pooling |

Invent a long random password for each of the last two. Then, from your machine, with those three
variables set in the shell, create the tables and roles:

```bash
pnpm db:deploy
```

On Supabase, which has not been tried, the pooled connection strings use names such as
`keyline_app.<project>`; those are accepted. Turn its Data API off. It would otherwise offer the
tables that have no policies, users and sessions among them, to anyone with the project's public key.

Run it again after each release that adds a migration. It is deliberately not part of the build, so
a preview build cannot change the production database.

## 2. Storage

Create a bucket (AWS S3, Cloudflare R2 or similar), set the five `S3_*` variables and `APP_URL`, and
run `pnpm storage:setup` once so the browser may upload to it.

## 3. Email

Sign-in links go over SMTP. With Resend: `EMAIL_SERVER_HOST=smtp.resend.com`,
`EMAIL_SERVER_PORT=465`, `EMAIL_SERVER_USER=resend`, `EMAIL_SERVER_PASSWORD=<API key>`, and
`EMAIL_FROM` on a domain you have verified. Set `RESEND_API_KEY` too, so notifications are not sent
twice when a job is retried.

## 4. Environment variables

Set everything in [`.env.example`](../.env.example) that applies, in the Vercel project, before the
first build: the build checks them. Generate new values for `AUTH_SECRET`, `CRON_SECRET`,
`INBOUND_WEBHOOK_SECRET` and `STRIPE_WEBHOOK_SECRET`; the local ones are refused outside localhost.
Leave `DIRECT_DATABASE_URL` out of Vercel: the running app never needs it.

`APP_URL` is the production address. On preview deployments it may be left unset for the Preview
environment, and the deployment's own address is used.

## 5. Stripe

Set both test keys, then add a webhook endpoint for `https://<your-app>/api/webhooks/stripe` with
the events `payment_intent.succeeded` and `payment_intent.payment_failed`. Put its signing secret in
`STRIPE_WEBHOOK_SECRET`.

## 6. Import into Vercel

Import the repository. Next.js and pnpm are detected.

[`vercel.json`](../vercel.json) runs the three cron routes once a day, which is the most Vercel's
Hobby plan allows. Queued work also runs straight after the request that created it, so the daily
run only picks up retries. On a paid plan, run `/api/cron/jobs` every few minutes and
`/api/cron/sla` hourly.

## 7. Preview smoke tests

With the repository connected to Vercel, `.github/workflows/preview.yml` runs after each preview
deployment. If previews require a Vercel login, create a "Protection Bypass for Automation" secret
in the project and add it to GitHub as `VERCEL_AUTOMATION_BYPASS_SECRET`. The test for the database
needs the Preview environment to have its own database, or a shared demo one.

If the repository is public, leave Git Fork Protection on (Project Settings, Security; it is on by
default). Without it, a stranger's pull request would be built with your environment variables.

## Demo site

`DEMO_LOGINS=true` adds buttons that sign in as the seeded owner, manager, tenant or partner with no
password. Load the data with `pnpm db:seed:demo`.

**Anyone who can reach the site can then use those accounts.** Use it only with a database that holds
nothing but demo data. Visitors can change that data and upload photos, and if `ANTHROPIC_API_KEY`
is set they can spend it, within the assistant's rate limits.
