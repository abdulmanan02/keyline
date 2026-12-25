-- 5 organizations, 40,000 requests each. Run as the owner against a throwaway database.
INSERT INTO "Organization" (id, name, slug)
SELECT 'org_' || o, 'Org ' || o, 'org-' || o FROM generate_series(1, 5) o;

INSERT INTO "User" (id, email)
SELECT 'manager_' || o, 'manager_' || o || '@perf.test' FROM generate_series(1, 5) o;
INSERT INTO "User" (id, email)
SELECT 'tenant_' || o || '_' || t, 'tenant_' || o || '_' || t || '@perf.test'
FROM generate_series(1, 5) o, generate_series(1, 200) t;

INSERT INTO "Membership" (id, "organizationId", "userId", role)
SELECT 'm_' || o, 'org_' || o, 'manager_' || o, 'MANAGER' FROM generate_series(1, 5) o;
INSERT INTO "Membership" (id, "organizationId", "userId", role)
SELECT 'mt_' || o || '_' || t, 'org_' || o, 'tenant_' || o || '_' || t, 'TENANT'
FROM generate_series(1, 5) o, generate_series(1, 200) t;

INSERT INTO "Property" (id, "organizationId", name, "addressLine", city, postcode)
SELECT 'p_' || o, 'org_' || o, 'Block ' || o, '1 High Street', 'Leeds', 'LS1' FROM generate_series(1, 5) o;
INSERT INTO "Unit" (id, "organizationId", "propertyId", label)
SELECT 'u_' || o || '_' || t, 'org_' || o, 'p_' || o, t::text
FROM generate_series(1, 5) o, generate_series(1, 200) t;

INSERT INTO "MaintenanceRequest"
  (id, "organizationId", "unitId", "createdById", title, description, category, priority, status,
   "createdAt", "updatedAt")
SELECT 'r_' || o || '_' || n, 'org_' || o, 'u_' || o || '_' || (1 + n % 200),
       'tenant_' || o || '_' || (1 + n % 200), 'Request ' || n, 'Text', 'PLUMBING', 'MEDIUM',
       (ARRAY['NEW','TRIAGED','QUOTED','APPROVED','SCHEDULED','IN_PROGRESS','DONE','DONE','DONE','CANCELLED'])[1 + n % 10]::"RequestStatus",
       timestamp '2025-01-01' + n * interval '10 minutes', timestamp '2025-01-01'
FROM generate_series(1, 5) o, generate_series(1, 40000) n;

ANALYZE;
