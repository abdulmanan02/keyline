# Keyline

A multi-tenant property maintenance platform. Tenants report faults, property managers triage them,
service partners quote and do the work, and the manager approves and pays. One installation serves
many organizations, and each sees only its own data.

Built with Next.js, TypeScript, PostgreSQL row level security, Prisma, Auth.js, Stripe (test mode)
and the Claude API, which powers the in-app assistant. There is no hosted demo yet; [docs/deploy.md](docs/deploy.md) covers putting one up.

| Requests                                      | A request, from quote to invoice        | The assistant asks first                             |
| --------------------------------------------- | --------------------------------------- | ---------------------------------------------------- |
| ![List of requests](docs/images/requests.png) | ![One request](docs/images/request.png) | ![Assistant confirmation](docs/images/assistant.png) |

## Architecture

```mermaid
flowchart LR
  browser([Browser]) --> app[Next.js app]
  stripe[[Stripe]] -- signed webhooks --> app
  inbound[[Inbound messages]] -- signed webhooks --> app
  cron([Cron]) -- bearer token --> app

  app -- "keyline_app role, row level security" --> db[(PostgreSQL)]
  app -- "keyline_worker role" --> db
  app -- presigned URLs --> storage[(S3 storage)]
  app -- assistant turns --> llm[[Claude API]]
  app -- payment intents --> stripe

  db -- "job table" --> jobs[Job runner, in the app]
  jobs -- email and calendar invites --> mail[[SMTP or Resend]]
```

There is no separate worker process. Jobs are rows in PostgreSQL, claimed with
`FOR UPDATE SKIP LOCKED`; they run after the response that queued them, and cron picks up retries.

## How access control works

Every request is checked twice.

1. **In the application.** Pages, server actions and route handlers check the caller's role before
   touching an organization's data ([`requireRole`](src/lib/guards.ts) and
   [page helpers](src/lib/context.ts)). The role is read from the database on each request, so a
   change applies at once.
2. **In PostgreSQL.** The app connects as a role that owns no tables and cannot bypass policies.
   Each transaction carries the user and organization ids, and
   [row level security](docs/rls.md) decides which rows exist for them.

A query that forgets its `where` clause therefore returns only what the caller may see. The
[access matrix test](src/lib/access-matrix.int.test.ts) makes exactly that mistake on purpose, for
every role and table, and fails if a new table is added without row level security.

Webhooks and jobs have no signed-in user. They use a second role that can reach only what they need.
The Auth.js tables (users, sessions, tokens) have no policies, because sign-in happens before there
is a user to check.

## Highlights

- [Request state machine](src/lib/request-status.ts): who may move a request where, enforced again by
  a database trigger.
- [Idempotent payment webhooks](src/server/stripe-webhook.ts) and a
  [retry queue](src/server/jobs/queue.ts): a replayed or out-of-order event cannot pay twice.
- [Assistant tools](src/server/assistant/tools.ts) that run with the user's own permissions, ask
  before changing anything, and log every call. [Scenario evals](evals/scenarios.ts) check behaviour
  against a real model.
- [Listing performance](docs/perf.md): a tenant's first page went from 1.6 s to 2 ms on 200,000
  requests.
- Rate limits on sign-in, uploads, webhooks and the assistant, counted in PostgreSQL with keyed hashes.

## Running locally

Needs Node 22+, pnpm 10 and Docker.

```sh
docker compose up -d --wait
pnpm install
pnpm dev:fresh
```

The last one creates `.env` if there is none, sets up the database and storage, loads demo data and
starts the app. Afterwards `pnpm dev` is enough.

Open http://localhost:3000 and sign in as `owner@acme.test` (also `manager@`, `tenant@` and
`partner@`, at `acme.test` or `birch.test`). The sign-in link arrives in Mailpit at
http://localhost:8025.

Without any keys, payments are simulated and the assistant is a rule-based demo that understands a
few set phrases, such as `report: the tap is leaking`. To use the real services, add Stripe test
keys to `.env`, and for the assistant:

```sh
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

After `ant auth login`, also set `ASSISTANT_PROVIDER=anthropic` in `.env`. The default model,
`claude-opus-5-6`, needs 30-day data retention on the account, and every message costs money;
`ASSISTANT_MODEL` picks another.

## Testing

| Command          | What it covers                                                | Needs                    |
| ---------------- | ------------------------------------------------------------- | ------------------------ |
| `pnpm test:unit` | Pure logic                                                    | nothing                  |
| `pnpm test`      | The above, plus services and policies against a real database | `docker compose up -d`   |
| `pnpm e2e`       | The main journeys in a browser, on a production build         | the same, port 3000 free |
| `pnpm e2e:smoke` | Read-only checks of a deployment at `BASE_URL`                | a running deployment     |
| `pnpm eval`      | The assistant against a real model                            | credentials; costs money |

Integration and browser tests use their own databases (`keyline_test`, `keyline_e2e`) and wipe them.
Install the browser once with `pnpm exec playwright install chromium`.

Before committing: `pnpm typecheck && pnpm lint && pnpm test`. CI adds a dependency audit and a
secret scan.

## Known limits

- Photos that are uploaded but never attached to a request are not cleaned up.
- On Vercel's free plan cron runs daily, so a failed email may wait until then to be retried.
- Payments are test mode only; live Stripe keys are refused.
- Cancelling a request voids an unpaid invoice. One already paid has to be refunded in Stripe.
- The inbound message endpoint stands in for a WhatsApp integration; it is not one.

## Decision records

- [0001: Record decisions](docs/adr/0001-record-decisions.md)
- [0002: Authorization](docs/adr/0002-authorization.md)
- [0003: Row level security](docs/adr/0003-row-level-security.md)
- [0004: Assistant tools and confirmation](docs/adr/0004-assistant-tools-and-confirmation.md)
