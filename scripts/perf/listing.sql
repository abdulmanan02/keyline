-- The request list queries, as the application runs them: restricted role, with context.
\set QUIET on
BEGIN;
SET LOCAL ROLE keyline_app;
SELECT set_config('app.current_org_id', 'org_3', true) \g /dev/null
SELECT set_config('app.current_user_id', 'manager_3', true) \g /dev/null

\echo '=== Triage, first page'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM "MaintenanceRequest" WHERE "organizationId" = 'org_3'
ORDER BY "createdAt" DESC, id DESC LIMIT 21;

\echo '=== Triage, filtered to one status'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM "MaintenanceRequest" WHERE "organizationId" = 'org_3' AND status = 'NEW'
ORDER BY "createdAt" DESC, id DESC LIMIT 21;

\echo '=== Tenant, own requests'
SELECT set_config('app.current_user_id', 'tenant_3_7', true) \g /dev/null
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT * FROM "MaintenanceRequest" WHERE "organizationId" = 'org_3'
ORDER BY "createdAt" DESC, id DESC LIMIT 50;
ROLLBACK;
