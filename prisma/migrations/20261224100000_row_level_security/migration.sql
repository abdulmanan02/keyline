-- Row level security for tenant tables. See docs/rls.md before adding a table.
--
-- The application connects as keyline_app, which owns nothing and cannot bypass these policies.
-- Migrations and the seed run as the table owner, which does bypass them. That is also why the
-- SECURITY DEFINER helpers below can read Membership without recursing into its policies, so do not
-- add FORCE ROW LEVEL SECURITY.

-- Created without a password or login; `pnpm db:deploy` sets those from DATABASE_URL.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'keyline_app') THEN
    CREATE ROLE keyline_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END
$$;

-- Grants are explicit so that a new table is unreachable until someone decides otherwise.
GRANT USAGE ON SCHEMA public TO keyline_app;
GRANT SELECT, INSERT, UPDATE ON "User" TO keyline_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Account", "Session", "VerificationToken" TO keyline_app;
GRANT SELECT, UPDATE ON "Organization" TO keyline_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Membership", "Property", "Unit", "Lease" TO keyline_app;
GRANT SELECT, INSERT, UPDATE ON "MaintenanceRequest" TO keyline_app;
GRANT SELECT, INSERT ON "RequestEvent" TO keyline_app;

-- Context, set per transaction by the application.
CREATE FUNCTION app_user_id() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.current_user_id', true), '') $$;

CREATE FUNCTION app_org_id() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.current_org_id', true), '') $$;

-- The role comes from the database, never from the application.
CREATE FUNCTION app_role() RETURNS "Role" LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS
$$
  SELECT "role" FROM "Membership"
  WHERE "userId" = app_user_id() AND "organizationId" = app_org_id()
$$;

CREATE FUNCTION app_is_staff() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(app_role() IN ('OWNER', 'MANAGER'), false) $$;

-- Units a tenant reaches through a lease, or a partner through an assigned request.
CREATE FUNCTION app_visible_unit_ids() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS
$$
  SELECT "unitId" FROM "Lease"
  WHERE app_role() = 'TENANT' AND "organizationId" = app_org_id() AND "tenantId" = app_user_id()
  UNION
  SELECT "unitId" FROM "MaintenanceRequest"
  WHERE app_role() = 'PARTNER' AND "organizationId" = app_org_id() AND "partnerId" = app_user_id()
$$;

ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Property" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Unit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Lease" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MaintenanceRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RequestEvent" ENABLE ROW LEVEL SECURITY;

-- Organization: visible to its members (the switcher needs all of them), editable by owners.
CREATE POLICY member_read ON "Organization" FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM "Membership" m
    WHERE m."organizationId" = "Organization"."id" AND m."userId" = app_user_id()
  )
);
CREATE POLICY owner_update ON "Organization" FOR UPDATE
  USING ("id" = app_org_id() AND app_role() = 'OWNER')
  WITH CHECK ("id" = app_org_id() AND app_role() = 'OWNER');

-- Membership: everyone sees their own rows, staff see the organization's, owners change them.
CREATE POLICY self_read ON "Membership" FOR SELECT USING ("userId" = app_user_id());
CREATE POLICY staff_read ON "Membership" FOR SELECT
  USING ("organizationId" = app_org_id() AND app_is_staff());
CREATE POLICY owner_insert ON "Membership" FOR INSERT
  WITH CHECK ("organizationId" = app_org_id() AND app_role() = 'OWNER');
CREATE POLICY owner_update ON "Membership" FOR UPDATE
  USING ("organizationId" = app_org_id() AND app_role() = 'OWNER')
  WITH CHECK ("organizationId" = app_org_id() AND app_role() = 'OWNER');
CREATE POLICY owner_delete ON "Membership" FOR DELETE
  USING ("organizationId" = app_org_id() AND app_role() = 'OWNER');

-- Property, Unit, Lease: staff manage them; tenants and partners read what concerns them.
CREATE POLICY staff_all ON "Property"
  USING ("organizationId" = app_org_id() AND app_is_staff())
  WITH CHECK ("organizationId" = app_org_id() AND app_is_staff());
CREATE POLICY member_read ON "Property" FOR SELECT USING (
  "organizationId" = app_org_id()
  -- Unit's own policy applies inside this subquery.
  AND EXISTS (SELECT 1 FROM "Unit" u WHERE u."propertyId" = "Property"."id")
);

CREATE POLICY staff_all ON "Unit"
  USING ("organizationId" = app_org_id() AND app_is_staff())
  WITH CHECK ("organizationId" = app_org_id() AND app_is_staff());
CREATE POLICY member_read ON "Unit" FOR SELECT
  USING ("organizationId" = app_org_id() AND "id" IN (SELECT app_visible_unit_ids()));

CREATE POLICY staff_all ON "Lease"
  USING ("organizationId" = app_org_id() AND app_is_staff())
  WITH CHECK ("organizationId" = app_org_id() AND app_is_staff());
CREATE POLICY tenant_read ON "Lease" FOR SELECT USING (
  "organizationId" = app_org_id() AND app_role() = 'TENANT' AND "tenantId" = app_user_id()
);

-- MaintenanceRequest: no delete for anyone (there is a CANCELLED status instead).
CREATE POLICY staff_read ON "MaintenanceRequest" FOR SELECT
  USING ("organizationId" = app_org_id() AND app_is_staff());
CREATE POLICY staff_insert ON "MaintenanceRequest" FOR INSERT
  WITH CHECK ("organizationId" = app_org_id() AND app_is_staff());
CREATE POLICY staff_update ON "MaintenanceRequest" FOR UPDATE
  USING ("organizationId" = app_org_id() AND app_is_staff())
  WITH CHECK ("organizationId" = app_org_id() AND app_is_staff());
CREATE POLICY tenant_read ON "MaintenanceRequest" FOR SELECT USING (
  "organizationId" = app_org_id() AND app_role() = 'TENANT' AND "createdById" = app_user_id()
);
CREATE POLICY tenant_insert ON "MaintenanceRequest" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id()
  AND app_role() = 'TENANT'
  AND "createdById" = app_user_id()
  AND "status" = 'NEW'
  AND "partnerId" IS NULL
  AND EXISTS (
    SELECT 1 FROM "Lease" l
    WHERE l."unitId" = "MaintenanceRequest"."unitId"
      AND l."tenantId" = app_user_id()
      AND l."startDate" <= CURRENT_DATE
      AND (l."endDate" IS NULL OR l."endDate" >= CURRENT_DATE)
  )
);
CREATE POLICY partner_read ON "MaintenanceRequest" FOR SELECT USING (
  "organizationId" = app_org_id() AND app_role() = 'PARTNER' AND "partnerId" = app_user_id()
);

-- RequestEvent: append-only (no UPDATE or DELETE grant), visible with its request.
CREATE POLICY request_read ON "RequestEvent" FOR SELECT USING (
  "organizationId" = app_org_id()
  -- The request's policies apply inside this subquery.
  AND EXISTS (SELECT 1 FROM "MaintenanceRequest" r WHERE r."id" = "RequestEvent"."requestId")
);
CREATE POLICY staff_insert ON "RequestEvent" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id() AND app_is_staff() AND "actorId" = app_user_id()
);
CREATE POLICY member_insert ON "RequestEvent" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id()
  AND "actorId" = app_user_id()
  AND EXISTS (SELECT 1 FROM "MaintenanceRequest" r WHERE r."id" = "RequestEvent"."requestId")
  AND (
    ("type" IN ('COMMENT', 'ATTACHMENT') AND "fromStatus" IS NULL AND "toStatus" IS NULL)
    -- The event a tenant writes when raising a request.
    OR (app_role() = 'TENANT' AND "type" = 'STATUS_CHANGE' AND "fromStatus" IS NULL
        AND "toStatus" = 'NEW')
  )
);
