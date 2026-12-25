# Keyline

A multi-tenant property maintenance platform. Owners manage properties, tenants raise
maintenance requests, and service partners quote and complete jobs.

Work in progress.

## Running locally

Needs Node 22+, pnpm 10 and Docker.

```sh
cp .env.example .env
docker compose up -d
pnpm install && pnpm db:deploy && pnpm db:seed && pnpm storage:setup
pnpm dev
```

Open http://localhost:3000 and sign in as `owner@acme.test` (also `manager@`, `tenant@` and
`partner@`, at `acme.test` or `birch.test`). The sign-in link arrives in Mailpit at
http://localhost:8025.

## Checks

```sh
pnpm typecheck && pnpm lint && pnpm test
```

The tests include integration tests, so PostgreSQL must be running. They use their own database,
`keyline_test`. `pnpm test:unit` runs without it.

## Access control

Roles are checked in the application and again by PostgreSQL row level security. See
[docs/rls.md](docs/rls.md).

## Decision records

See [docs/adr](docs/adr).
