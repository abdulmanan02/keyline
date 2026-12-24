# 0002. Check authorization in the application and in the database

Status: superseded by 0003

## Context

Keyline serves several property management companies from one database. A user holds a role per
organization (owner, manager, tenant or partner), and leaking one organization's data to another is
the worst failure the product can have.

## Decision

Two independent layers.

1. **Application.** Every server action and route handler that touches organization data calls
   `requireRole` (`src/lib/guards.ts`), which reads the membership from the database. This layer
   knows about roles and returns clear 401 and 403 errors.
2. **Database (planned).** PostgreSQL row level security on tenant tables, keyed on settings set per
   transaction. It limits the rows any query can see, including a query where the application check
   was forgotten. It is not in place yet.

Tenant tables carry `organizationId`, and composite foreign keys stop a child row from pointing at a
parent in another organization.

## Consequences

- One missed check in the application will not expose another organization's data once the database
  layer exists.
- Rules live in two places and must be kept in step; a role matrix test will cover both.
- Row level security is bypassed by superusers and table owners, so the application must connect as
  a separate, unprivileged role. The local setup currently connects as a superuser.
