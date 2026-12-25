-- Sending email means reading who and what it is about. Read only.
GRANT SELECT ON "Organization", "Membership", "Property", "Unit", "MaintenanceRequest", "Quote",
  "VisitSlot" TO keyline_worker;
GRANT SELECT ("id", "name", "email") ON "User" TO keyline_worker;
-- Jobs enqueue further jobs, one per recipient.

CREATE POLICY worker_read ON "Organization" FOR SELECT TO keyline_worker USING (true);
CREATE POLICY worker_read ON "Membership" FOR SELECT TO keyline_worker USING (true);
CREATE POLICY worker_read ON "Property" FOR SELECT TO keyline_worker USING (true);
CREATE POLICY worker_read ON "Unit" FOR SELECT TO keyline_worker USING (true);
CREATE POLICY worker_read ON "MaintenanceRequest" FOR SELECT TO keyline_worker USING (true);
CREATE POLICY worker_read ON "Quote" FOR SELECT TO keyline_worker USING (true);
CREATE POLICY worker_read ON "VisitSlot" FOR SELECT TO keyline_worker USING (true);
