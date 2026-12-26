-- A cancelled request must not stay payable. Staff may void an open invoice, and nothing else about
-- it: marking one paid is still only the webhook's job.
GRANT UPDATE ("status") ON "Invoice" TO keyline_app;
CREATE POLICY staff_void ON "Invoice" FOR UPDATE TO keyline_app
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()) AND "status" = 'OPEN')
  WITH CHECK ("organizationId" = app_org_id() AND (SELECT app_is_staff()) AND "status" = 'VOID');

-- Invoices of requests that were cancelled before this existed.
UPDATE "Invoice" SET "status" = 'VOID'
FROM "MaintenanceRequest" r
WHERE r."id" = "Invoice"."requestId" AND r."status" = 'CANCELLED' AND "Invoice"."status" = 'OPEN';
