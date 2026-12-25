-- CreateTable
CREATE TABLE "VisitSlot" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "requestId" TEXT,
    "bookedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VisitSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VisitSlot_requestId_key" ON "VisitSlot"("requestId");

-- CreateIndex
CREATE INDEX "VisitSlot_organizationId_partnerId_startsAt_idx" ON "VisitSlot"("organizationId", "partnerId", "startsAt");

-- AddForeignKey
ALTER TABLE "VisitSlot" ADD CONSTRAINT "VisitSlot_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitSlot" ADD CONSTRAINT "VisitSlot_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "MaintenanceRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "VisitSlot" ADD CONSTRAINT "VisitSlot_ends_after_start" CHECK ("endsAt" > "startsAt");
-- One person cannot be in two places, whichever organization booked them.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "VisitSlot" ADD CONSTRAINT "VisitSlot_no_overlap"
  EXCLUDE USING gist ("partnerId" WITH =, tsrange("startsAt", "endsAt") WITH &&);

GRANT SELECT, INSERT, DELETE ON "VisitSlot" TO keyline_app;
GRANT UPDATE ("requestId", "bookedAt") ON "VisitSlot" TO keyline_app;
ALTER TABLE "VisitSlot" ENABLE ROW LEVEL SECURITY;

CREATE POLICY staff_read ON "VisitSlot" FOR SELECT
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
-- Staff may book or release any slot, but only onto a request assigned to that partner.
CREATE POLICY staff_book ON "VisitSlot" FOR UPDATE
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()))
  WITH CHECK (
    "organizationId" = app_org_id() AND (SELECT app_is_staff())
    AND ("requestId" IS NULL OR EXISTS (
      SELECT 1 FROM "MaintenanceRequest" r
      WHERE r."id" = "VisitSlot"."requestId" AND r."partnerId" = "VisitSlot"."partnerId"
        AND r."organizationId" = "VisitSlot"."organizationId"
    ))
  );

CREATE POLICY partner_read ON "VisitSlot" FOR SELECT USING (
  "organizationId" = app_org_id() AND (SELECT app_role()) = 'PARTNER' AND "partnerId" = app_user_id()
);
CREATE POLICY partner_offer ON "VisitSlot" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id() AND app_role() = 'PARTNER' AND "partnerId" = app_user_id()
  AND "requestId" IS NULL
);
CREATE POLICY partner_withdraw ON "VisitSlot" FOR DELETE USING (
  "organizationId" = app_org_id() AND (SELECT app_role()) = 'PARTNER'
  AND "partnerId" = app_user_id() AND "requestId" IS NULL
);

-- A tenant sees their own booking, and the free times of a partner waiting to visit them. The
-- MaintenanceRequest policies apply inside these subqueries, so "r" is always the tenant's own.
CREATE POLICY tenant_read ON "VisitSlot" FOR SELECT USING (
  "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT'
  AND EXISTS (
    SELECT 1 FROM "MaintenanceRequest" r
    WHERE r."id" = "VisitSlot"."requestId"
      OR ("VisitSlot"."requestId" IS NULL AND r."partnerId" = "VisitSlot"."partnerId"
          AND r."status" = 'APPROVED')
  )
);
CREATE POLICY tenant_book ON "VisitSlot" FOR UPDATE
  USING (
    "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT' AND "requestId" IS NULL
  )
  WITH CHECK (
    "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT'
    AND EXISTS (
      SELECT 1 FROM "MaintenanceRequest" r
      WHERE r."id" = "VisitSlot"."requestId" AND r."partnerId" = "VisitSlot"."partnerId"
        AND r."status" = 'APPROVED'
    )
  );

-- VisitSlot's policies read MaintenanceRequest, so a MaintenanceRequest policy that read VisitSlot
-- directly would recurse. This function looks without applying policies.
CREATE FUNCTION app_request_has_visit(request_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (SELECT 1 FROM "VisitSlot" WHERE "requestId" = request_id) $$;

-- Booking a visit moves the tenant's request from APPROVED to SCHEDULED.
CREATE POLICY tenant_schedule ON "MaintenanceRequest" FOR UPDATE
  USING (
    "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT'
    AND "createdById" = app_user_id() AND "status" = 'APPROVED'
  )
  WITH CHECK (
    "organizationId" = app_org_id() AND (SELECT app_role()) = 'TENANT'
    AND "createdById" = app_user_id() AND "status" = 'SCHEDULED'
    AND app_request_has_visit("id")
  );

CREATE OR REPLACE FUNCTION app_guard_request_update() RETURNS trigger LANGUAGE plpgsql AS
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
    (actor_role = 'TENANT' AND (
      (OLD."status" = 'NEW' AND NEW."status" = 'CANCELLED')
      OR (OLD."status" = 'APPROVED' AND NEW."status" = 'SCHEDULED')
    ))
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
        (app_role() = 'TENANT' AND "toStatus" IN ('NEW', 'SCHEDULED', 'CANCELLED'))
        OR (app_role() = 'PARTNER' AND "toStatus" IN ('QUOTED', 'IN_PROGRESS', 'DONE'))
      )
    )
  )
);
