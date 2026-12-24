# Keyline

A multi-tenant property maintenance platform. Owners manage properties, tenants raise
maintenance requests, and service partners quote and complete jobs.

Work in progress.

## Running locally

Needs Node 22+, pnpm 10 and Docker.

```sh
cp .env.example .env
docker compose up -d
pnpm install && pnpm db:deploy && pnpm db:seed
pnpm dev
```

Open http://localhost:3000 and sign in as `owner@acme.test` (also `manager@`, `tenant@` and
`partner@`, at `acme.test` or `birch.test`). The sign-in link arrives in Mailpit at
http://localhost:8025.

## Checks

```sh
pnpm typecheck && pnpm lint && pnpm test
```

## Decision records

See [docs/adr](docs/adr).
