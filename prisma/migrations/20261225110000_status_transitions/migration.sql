-- Let tenants cancel a new request and partners move assigned work along. The rules repeat the
-- tenant and partner rows of src/lib/request-status.ts.

CREATE POLICY tenant_cancel ON "MaintenanceRequest" FOR UPDATE
  USING (
    "organizationId" = app_org_id() AND app_role() = 'TENANT'
    AND "createdById" = app_user_id() AND "status" = 'NEW'
  )
  WITH CHECK (
    "organizationId" = app_org_id() AND app_role() = 'TENANT'
    AND "createdById" = app_user_id() AND "status" = 'CANCELLED'
  );

CREATE POLICY partner_progress ON "MaintenanceRequest" FOR UPDATE
  USING (
    "organizationId" = app_org_id() AND app_role() = 'PARTNER'
    AND "partnerId" = app_user_id() AND "status" IN ('TRIAGED', 'SCHEDULED', 'IN_PROGRESS')
  )
  WITH CHECK (
    "organizationId" = app_org_id() AND app_role() = 'PARTNER'
    AND "partnerId" = app_user_id() AND "status" IN ('QUOTED', 'IN_PROGRESS', 'DONE')
  );

-- Policies choose rows. This limits what a tenant or partner can change on them: the status only,
-- and only along the allowed edges. Staff and the table owner are not restricted here.
CREATE FUNCTION app_guard_request_update() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  actor_role "Role" := app_role();
BEGIN
  IF actor_role IS NULL OR actor_role IN ('OWNER', 'MANAGER') THEN
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - ARRAY['status', 'updatedAt'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'updatedAt']) THEN
    RAISE EXCEPTION 'permission denied: only the status may be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW."status" <> OLD."status" AND NOT (
    (actor_role = 'TENANT' AND OLD."status" = 'NEW' AND NEW."status" = 'CANCELLED')
    OR (actor_role = 'PARTNER' AND (
      (OLD."status" = 'TRIAGED' AND NEW."status" = 'QUOTED')
      OR (OLD."status" = 'SCHEDULED' AND NEW."status" = 'IN_PROGRESS')
      OR (OLD."status" = 'IN_PROGRESS' AND NEW."status" = 'DONE')
    ))
  ) THEN
    RAISE EXCEPTION 'permission denied: that status change is not allowed' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER guard_request_update BEFORE UPDATE ON "MaintenanceRequest"
  FOR EACH ROW EXECUTE FUNCTION app_guard_request_update();

-- A status change event must match the status the request now has.
DROP POLICY member_insert ON "RequestEvent";
CREATE POLICY member_insert ON "RequestEvent" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id()
  AND "actorId" = app_user_id()
  AND EXISTS (SELECT 1 FROM "MaintenanceRequest" r WHERE r."id" = "RequestEvent"."requestId")
  AND (
    ("type" IN ('COMMENT', 'ATTACHMENT') AND "fromStatus" IS NULL AND "toStatus" IS NULL)
    OR (
      "type" = 'STATUS_CHANGE'
      AND EXISTS (
        SELECT 1 FROM "MaintenanceRequest" r
        WHERE r."id" = "RequestEvent"."requestId" AND r."status" = "RequestEvent"."toStatus"
      )
      AND (
        (app_role() = 'TENANT' AND "toStatus" IN ('NEW', 'CANCELLED'))
        OR (app_role() = 'PARTNER' AND "toStatus" IN ('QUOTED', 'IN_PROGRESS', 'DONE'))
      )
    )
  )
);
