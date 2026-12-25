-- CreateEnum
CREATE TYPE "ToolOutcome" AS ENUM ('SUCCEEDED', 'FAILED', 'DECLINED');

-- CreateTable
CREATE TABLE "AssistantToolCall" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "outcome" "ToolOutcome" NOT NULL,
    "error" TEXT,
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantToolCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantToolCall_organizationId_createdAt_idx" ON "AssistantToolCall"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantToolCall_conversationId_idx" ON "AssistantToolCall"("conversationId");

-- AddForeignKey
ALTER TABLE "AssistantToolCall" ADD CONSTRAINT "AssistantToolCall_conversationId_organizationId_userId_fkey" FOREIGN KEY ("conversationId", "organizationId", "userId") REFERENCES "AssistantConversation"("id", "organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;


GRANT SELECT, INSERT ON "AssistantToolCall" TO keyline_app;
ALTER TABLE "AssistantToolCall" ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_or_staff_read ON "AssistantToolCall" FOR SELECT USING (
  "organizationId" = app_org_id() AND ("userId" = app_user_id() OR (SELECT app_is_staff()))
);
CREATE POLICY own_insert ON "AssistantToolCall" FOR INSERT WITH CHECK (
  "organizationId" = app_org_id() AND "userId" = app_user_id()
);
