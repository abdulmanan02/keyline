ALTER TABLE "MaintenanceRequest" ADD COLUMN "slaBreachedAt" TIMESTAMP(3);

-- Only the rows the check still has to look at. (Prisma does not model partial indexes.)
CREATE INDEX "MaintenanceRequest_slaPending_idx" ON "MaintenanceRequest" ("slaDueAt")
  WHERE "slaBreachedAt" IS NULL AND "status" NOT IN ('DONE', 'CANCELLED');

GRANT UPDATE ("slaBreachedAt", "updatedAt") ON "MaintenanceRequest" TO keyline_worker;
CREATE POLICY worker_update ON "MaintenanceRequest" FOR UPDATE TO keyline_worker
  USING (true) WITH CHECK (true);
