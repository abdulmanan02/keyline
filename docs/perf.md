# Request listing performance

Measured on PostgreSQL 16 in Docker on a development laptop, with 200,000 requests across five
organizations (40,000 in the one queried), as the `keyline_app` role with row level security on.
Times are single runs with a warm cache; read them as orders of magnitude.

| Query                 | Before   | Index only | Index and policy change |
| --------------------- | -------- | ---------- | ----------------------- |
| Triage, first page    | 1,159 ms | 1.4 ms     | 0.7 ms                  |
| Triage, one status    | 1,079 ms | 5.5 ms     | 0.2 ms                  |
| Tenant's own requests | 1,569 ms | 395 ms     | 2.2 ms                  |

## Before

The only usable index was on `organizationId`, and every row in the organization was read and sorted:

```
Limit (actual time=1159.221..1159.223 rows=21 loops=1)
  Buffers: shared hit=240726
  ->  Sort (top-N heapsort)
        ->  Index Scan using "MaintenanceRequest_organizationId_idx" (rows=40000)
              Filter: (... app_role() = 'TENANT' ... OR app_role() = ANY ('{OWNER,MANAGER}') ...)
```

240,000 buffer hits for 21 rows: the policies call `app_role()`, which looks up `Membership`, once
for every row scanned.

## Changes

1. An index on `(organizationId, createdAt DESC, id DESC)`, matching the order of the list and its
   keyset cursor. It replaces the single column index.
2. In the policies, `app_role()` became `(SELECT app_role())`. PostgreSQL then evaluates it once per
   statement (an `InitPlan`) instead of once per row. The access matrix tests are unchanged and pass.

## After

```
Limit (actual time=0.576..0.579 rows=21 loops=1)
  Buffers: shared hit=93
  InitPlan 1 ...
  ->  Index Scan using "MaintenanceRequest_organizationId_createdAt_id_idx" (rows=21)
        Index Cond: ("organizationId" = 'org_3')
```

## Tried and left out

An index on `(organizationId, status, createdAt, id)` for the status filter. The planner did not
choose it, even with the status concentrated in old rows (8 to 11 ms either way), so it would only
have slowed writes. Worth measuring again if rare-status filters become slow.

## Reproducing

Create an empty database, apply the migrations, then run `scripts/perf/seed.sql` as the owner and
`scripts/perf/listing.sql` to see the plans.
