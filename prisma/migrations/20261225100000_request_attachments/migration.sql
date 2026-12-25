ALTER TABLE "RequestEvent"
  ADD COLUMN "attachmentKey" TEXT,
  ADD COLUMN "attachmentType" TEXT,
  ADD COLUMN "attachmentSize" INTEGER;

CREATE UNIQUE INDEX "RequestEvent_attachmentKey_key" ON "RequestEvent"("attachmentKey");

-- A file belongs to an ATTACHMENT event and lives under its organization's prefix, so a row can
-- never point at another organization's object.
ALTER TABLE "RequestEvent" ADD CONSTRAINT "RequestEvent_attachment_check" CHECK (
  ("type" = 'ATTACHMENT') = ("attachmentKey" IS NOT NULL)
  AND ("attachmentKey" IS NULL) = ("attachmentType" IS NULL)
  AND ("attachmentKey" IS NULL) = ("attachmentSize" IS NULL)
  AND ("attachmentKey" IS NULL OR starts_with("attachmentKey", "organizationId" || '/'))
);
