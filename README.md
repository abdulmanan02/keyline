# Keyline

A multi-tenant property maintenance platform. Owners manage properties, tenants raise
maintenance requests, and service partners quote and complete jobs.

Work in progress.

## Running locally

Needs Node 22+, pnpm 10 and Docker.

```sh
cp .env.example .env
docker compose up -d
pnpm install && pnpm dev
```

## Checks

```sh
pnpm typecheck && pnpm lint && pnpm test
```

## Decision records

See [docs/adr](docs/adr).
