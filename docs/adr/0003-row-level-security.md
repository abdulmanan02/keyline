# 0003. Enforce tenant isolation with row level security

Status: accepted. Supersedes 0002.

## Context

0002 chose two layers of authorization and left the database layer to be built.

## Decision

Keep both layers. The application checks roles with `requireRole`. PostgreSQL row level security,
under a restricted `keyline_app` role, limits rows using a user and organization id set per
transaction, and reads the role from `Membership`. Details are in [docs/rls.md](../rls.md).

## Consequences

- A forgotten filter or role check does not expose another organization's data.
- Every query on tenant tables runs inside a transaction, which adds round trips.
- Two database URLs are needed: one for the app and one for migrations.
- Rules live in two places; the access matrix test covers the database side.
