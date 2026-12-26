# Row level security

PostgreSQL limits which rows the application can see and change, so a query that forgets to filter
by organization returns nothing it should not. The role checks in the application
(`src/lib/guards.ts`) still apply; this is the second layer.

## How it works

| Piece                                                                                  | Where                              |
| -------------------------------------------------------------------------------------- | ---------------------------------- |
| The app connects as `keyline_app`, which owns no tables and cannot bypass policies     | `DATABASE_URL`                     |
| Migrations and the seed connect as the owner, which policies do not restrict           | `DIRECT_DATABASE_URL`              |
| `db.$withRls({ userId, organizationId }, tx => ...)` sets both ids for one transaction | `src/lib/rls.ts`                   |
| Policies read those ids and look up the role in `Membership`                           | the `row_level_security` migration |

Without a context, tenant tables look empty.

```ts
const { userId } = await requireRole(organizationId, ["OWNER", "MANAGER"]);
const properties = await db.$withRls({ userId, organizationId }, (tx) => tx.property.findMany());
```

Use `tx` inside the callback. A query on `db` itself runs outside the transaction, without context.

## Who can do what

All rows are limited to the organization in context, except that users can always read their own
memberships and the organizations they belong to.

| Table                                   | Owner                             | Manager                           | Tenant                                                         | Partner                                         |
| --------------------------------------- | --------------------------------- | --------------------------------- | -------------------------------------------------------------- | ----------------------------------------------- |
| Organization                            | read, rename                      | read                              | read                                                           | read                                            |
| Membership                              | full                              | read                              | own                                                            | own                                             |
| Property, Unit                          | full                              | full                              | read, where they hold a lease                                  | read, where assigned a job                      |
| Lease                                   | full                              | full                              | read own                                                       | none                                            |
| MaintenanceRequest                      | read, create, update              | read, create, update              | read own, create for a currently leased unit, cancel while new | read assigned, move its status                  |
| Quote                                   | read, approve or reject           | read, approve or reject           | none                                                           | read own, submit on an assigned triaged request |
| RequestEvent                            | read, add                         | read, add                         | on own requests: read, comment, attach                         | on assigned requests: read, comment, attach     |
| VisitSlot                               | read, book, release               | read, book, release               | own booking, and free times for their approved requests; book  | own: offer, read, withdraw                      |
| AuditLog                                | read, add                         | read, add                         | add only                                                       | add only                                        |
| AssistantConversation, AssistantMessage | own only                          | own only                          | own only                                                       | own only                                        |
| AssistantToolCall                       | read all, add own                 | read all, add own                 | own only                                                       | own only                                        |
| Invoice                                 | read, raise for an approved quote | read, raise for an approved quote | none                                                           | read for own quotes                             |
| Payment                                 | read, start                       | read, start                       | none                                                           | none                                            |

No role can delete a request, or edit or delete history. `src/lib/access-matrix.int.test.ts` checks
this table against the database.

## What it does not cover

- `User`, `Account`, `Session` and `VerificationToken` have no policies, because sign-in has to read
  them before there is a user. Do not put organization data in them.
- The policies trust the ids the application sets. They protect against a missing filter or check,
  not against someone who can run arbitrary SQL through the app.
- Policies restrict rows, not columns. Which fields and status changes staff may make is the
  application's job.
- Foreign key checks and cascades ignore policies. Composite foreign keys keep children inside their
  organization, and deleting a property removes its units, requests and history.
- Column limits exist only for tenants and partners, through the `app_guard_request_update`
  trigger: they can change a request's status, along the edges in `src/lib/request-status.ts`, and
  nothing else.

## Adding a table safely

1. Give it an `organizationId`, an index, and a composite foreign key to its parent
   (`[parentId, organizationId]`).
2. Create the migration without applying it: `pnpm db:migrate --create-only --name add_thing`.
3. In that SQL file, grant only what is needed, enable row level security and write the policies:

   ```sql
   GRANT SELECT, INSERT, UPDATE ON "Thing" TO keyline_app;
   ALTER TABLE "Thing" ENABLE ROW LEVEL SECURITY;

   CREATE POLICY staff_all ON "Thing"
     USING ("organizationId" = app_org_id() AND app_is_staff())
     WITH CHECK ("organizationId" = app_org_id() AND app_is_staff());
   ```

4. Apply it with `pnpm db:migrate`.
5. Add the table to the fixtures and to the read and write matrices.

A table with no grant is unreachable from the app, and the tests fail if a table lacks row level
security. Two things to watch:

- A subquery inside a policy is filtered by the other table's policies. If two tables' policies query
  each other, PostgreSQL reports infinite recursion; use a `SECURITY DEFINER` function such as
  `app_visible_unit_ids()`.
- Do not use `FORCE ROW LEVEL SECURITY`. The helper functions rely on the owner being exempt.

## Work with no signed-in user

Webhooks and background jobs have nobody to act as, so every policy above shows them nothing. They do
not switch row level security off. They connect as a second role, `keyline_worker`
(`WORKER_DATABASE_URL`), which has its own policies and only these grants:

| Tables                                                     | `keyline_worker` may                |
| ---------------------------------------------------------- | ----------------------------------- |
| Job, WebhookEvent                                          | read, add, update                   |
| Organization, Membership, Property, Unit, Quote, VisitSlot | read                                |
| User                                                       | read `id`, `name`, `email`, `phone` |
| MaintenanceRequest                                         | read; update `slaBreachedAt`        |
| Invoice, Payment                                           | read; update status and dates       |
| AuditLog                                                   | add entries with no actor           |

It can reach every organization's rows in those tables, so `src/lib/db-worker.ts` is for system work
only. An inbound message finds its sender with this role, then raises the request as that tenant,
under the tenant's own policies.

The application role can only add to the job queue; it cannot read or change it.

## Rate limit counters

`RateLimit` has row level security on, no policies and no grants, so neither application role can
read or reset a counter. Both may call `rate_limit_hit`, which counts one attempt and returns the
total. Keys are keyed hashes: no email or IP address is stored.
