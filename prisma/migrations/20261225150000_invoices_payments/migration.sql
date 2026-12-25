-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('OPEN', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "stripePaymentIntentId" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_quoteId_key" ON "Invoice"("quoteId");

-- CreateIndex
CREATE INDEX "Invoice_organizationId_idx" ON "Invoice"("organizationId");

-- CreateIndex
CREATE INDEX "Invoice_requestId_idx" ON "Invoice"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_id_organizationId_key" ON "Invoice"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_invoiceId_key" ON "Payment"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_stripePaymentIntentId_key" ON "Payment"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "Payment_organizationId_idx" ON "Payment"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_invoiceId_organizationId_key" ON "Payment"("invoiceId", "organizationId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_requestId_organizationId_fkey" FOREIGN KEY ("requestId", "organizationId") REFERENCES "MaintenanceRequest"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_organizationId_fkey" FOREIGN KEY ("invoiceId", "organizationId") REFERENCES "Invoice"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;


-- The application can raise an invoice and start a payment. Only the webhook side can change them.
GRANT SELECT, INSERT ON "Invoice", "Payment" TO keyline_app;
ALTER TABLE "Invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Payment" ENABLE ROW LEVEL SECURITY;

CREATE POLICY staff_read ON "Invoice" FOR SELECT
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
CREATE POLICY partner_read ON "Invoice" FOR SELECT USING (
  "organizationId" = app_org_id() AND (SELECT app_role()) = 'PARTNER'
  -- Quote's policies apply here, so this is the partner's own quotes.
  AND EXISTS (SELECT 1 FROM "Quote" q WHERE q."id" = "Invoice"."quoteId")
);
-- An invoice has to repeat an approved quote exactly; there is no invoicing an arbitrary amount.
CREATE POLICY staff_insert ON "Invoice" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id() AND app_is_staff() AND "status" = 'OPEN' AND "paidAt" IS NULL
  AND EXISTS (
    SELECT 1 FROM "Quote" q
    WHERE q."id" = "Invoice"."quoteId" AND q."status" = 'APPROVED'
      AND q."requestId" = "Invoice"."requestId"
      AND q."amount" = "Invoice"."amount" AND q."currency" = "Invoice"."currency"
  )
);

CREATE POLICY staff_read ON "Payment" FOR SELECT
  USING ("organizationId" = app_org_id() AND (SELECT app_is_staff()));
CREATE POLICY staff_insert ON "Payment" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id() AND app_is_staff() AND "status" = 'PENDING'
);
