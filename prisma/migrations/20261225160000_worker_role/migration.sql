-- Webhooks and jobs act for the system, not for a signed-in user, so the user policies show them
-- nothing. Rather than let the app switch row level security off, they connect as a second role with
-- its own narrow grants and policies.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'keyline_worker') THEN
    CREATE ROLE keyline_worker NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO keyline_worker;

GRANT SELECT ON "Invoice", "Payment" TO keyline_worker;
GRANT UPDATE ("status", "paidAt") ON "Invoice" TO keyline_worker;
GRANT UPDATE ("status", "lastError", "updatedAt") ON "Payment" TO keyline_worker;
GRANT INSERT ON "AuditLog" TO keyline_worker;

CREATE POLICY worker_read ON "Invoice" FOR SELECT TO keyline_worker USING (true);
CREATE POLICY worker_update ON "Invoice" FOR UPDATE TO keyline_worker
  USING (true) WITH CHECK (true);
CREATE POLICY worker_read ON "Payment" FOR SELECT TO keyline_worker USING (true);
CREATE POLICY worker_update ON "Payment" FOR UPDATE TO keyline_worker
  USING (true) WITH CHECK (true);
CREATE POLICY worker_insert ON "AuditLog" FOR INSERT TO keyline_worker
  WITH CHECK ("actorId" IS NULL);
