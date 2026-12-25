-- DropIndex
DROP INDEX "MaintenanceRequest_organizationId_idx";

-- CreateIndex
CREATE INDEX "MaintenanceRequest_organizationId_createdAt_id_idx" ON "MaintenanceRequest"("organizationId", "createdAt" DESC, "id" DESC);


-- A policy that calls app_role() runs it, and its Membership lookup, once for every row scanned.
-- Wrapped in a scalar subquery it runs once per statement. The rules themselves are unchanged.
ALTER POLICY staff_read ON "Membership"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
ALTER POLICY owner_update ON "Membership"
  USING ("organizationId" = app_org_id() AND (SELECT app_role()) = 'OWNER')
  WITH CHECK ("organizationId" = app_org_id() AND (SELECT app_role()) = 'OWNER');
ALTER POLICY owner_delete ON "Membership"
  USING ("organizationId" = app_org_id() AND (SELECT app_role()) = 'OWNER');

ALTER POLICY staff_all ON "Property"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()))
  WITH CHECK ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
ALTER POLICY staff_all ON "Unit"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()))
  WITH CHECK ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
ALTER POLICY staff_all ON "Lease"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()))
  WITH CHECK ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
ALTER POLICY tenant_read ON "Lease" USING (
  "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT' AND "tenantId" = app_user_id()
);

ALTER POLICY staff_read ON "MaintenanceRequest"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
ALTER POLICY staff_update ON "MaintenanceRequest"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()))
  WITH CHECK ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
ALTER POLICY tenant_read ON "MaintenanceRequest" USING (
  "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT'
  AND "createdById" = app_user_id()
);
ALTER POLICY partner_read ON "MaintenanceRequest" USING (
  "organizationId" = app_org_id() AND (SELECT app_role()) = 'PARTNER'
  AND "partnerId" = app_user_id()
);
ALTER POLICY tenant_cancel ON "MaintenanceRequest"
  USING (
    "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT'
    AND "createdById" = app_user_id() AND "status" = 'NEW'
  )
  WITH CHECK (
    "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT'
    AND "createdById" = app_user_id() AND "status" = 'CANCELLED'
  );
ALTER POLICY partner_progress ON "MaintenanceRequest"
  USING (
    "organizationId" = app_org_id() AND (SELECT app_role()) = 'PARTNER'
    AND "partnerId" = app_user_id() AND "status" IN ('TRIAGED', 'SCHEDULED', 'IN_PROGRESS')
  )
  WITH CHECK (
    "organizationId" = app_org_id() AND (SELECT app_role()) = 'PARTNER'
    AND "partnerId" = app_user_id() AND "status" IN ('QUOTED', 'IN_PROGRESS', 'DONE')
  );

ALTER POLICY staff_read ON "Quote"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
ALTER POLICY staff_decide ON "Quote"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()) AND "status" = 'PENDING')
  WITH CHECK (
    "organizationId" = app_org_id() AND (SELECT app_is_staff())
    AND "status" IN ('APPROVED', 'REJECTED') AND "decidedById" = app_user_id()
  );
ALTER POLICY partner_read ON "Quote" USING (
  "organizationId" = app_org_id() AND (SELECT app_role()) = 'PARTNER'
  AND "partnerId" = app_user_id()
);
ALTER POLICY staff_read ON "AuditLog"
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
