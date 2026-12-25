-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "Quote" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "note" TEXT,
    "status" "QuoteStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Quote_organizationId_idx" ON "Quote"("organizationId");

-- CreateIndex
CREATE INDEX "Quote_requestId_idx" ON "Quote"("requestId");

-- CreateIndex
CREATE INDEX "Quote_partnerId_idx" ON "Quote"("partnerId");

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_requestId_organizationId_fkey" FOREIGN KEY ("requestId", "organizationId") REFERENCES "MaintenanceRequest"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Quote" ADD CONSTRAINT "Quote_amount_positive" CHECK ("amount" > 0);
CREATE UNIQUE INDEX "Quote_one_pending_per_request" ON "Quote"("requestId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "Quote_one_approved_per_request" ON "Quote"("requestId") WHERE "status" = 'APPROVED';

-- The amount cannot be edited after submission: only the decision columns are updatable.
GRANT SELECT, INSERT ON "Quote" TO keyline_app;
GRANT UPDATE ("status", "decidedAt", "decidedById") ON "Quote" TO keyline_app;
ALTER TABLE "Quote" ENABLE ROW LEVEL SECURITY;

CREATE POLICY staff_read ON "Quote" FOR SELECT
  USING ("organizationId" = app_org_id() AND app_is_staff());
CREATE POLICY staff_decide ON "Quote" FOR UPDATE
  USING ("organizationId" = app_org_id() AND app_is_staff() AND "status" = 'PENDING')
  WITH CHECK (
    "organizationId" = app_org_id() AND app_is_staff()
    AND "status" IN ('APPROVED', 'REJECTED') AND "decidedById" = app_user_id()
  );
CREATE POLICY partner_read ON "Quote" FOR SELECT
  USING ("organizationId" = app_org_id() AND app_role() = 'PARTNER' AND "partnerId" = app_user_id());
CREATE POLICY partner_insert ON "Quote" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id()
  AND app_role() = 'PARTNER'
  AND "partnerId" = app_user_id()
  AND "status" = 'PENDING'
  AND "decidedById" IS NULL
  AND EXISTS (
    SELECT 1 FROM "MaintenanceRequest" r
    WHERE r."id" = "Quote"."requestId" AND r."partnerId" = app_user_id() AND r."status" = 'TRIAGED'
  )
);
