ALTER TABLE "User" ADD COLUMN "phone" TEXT;
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- The message a request came from. Unique, so processing a message twice raises one request.
ALTER TABLE "MaintenanceRequest" ADD COLUMN "externalRef" TEXT;
CREATE UNIQUE INDEX "MaintenanceRequest_externalRef_key" ON "MaintenanceRequest"("externalRef");

-- To match a sender to a person. The request itself is raised as that person, under their rules.
GRANT SELECT ("phone") ON "User" TO keyline_worker;
