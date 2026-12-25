-- CreateTable
CREATE TABLE "AssistantConversation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "model" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantConversation_organizationId_userId_updatedAt_idx" ON "AssistantConversation"("organizationId", "userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantConversation_id_organizationId_userId_key" ON "AssistantConversation"("id", "organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantMessage_conversationId_seq_key" ON "AssistantMessage"("conversationId", "seq");

-- AddForeignKey
ALTER TABLE "AssistantConversation" ADD CONSTRAINT "AssistantConversation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantMessage" ADD CONSTRAINT "AssistantMessage_conversationId_organizationId_userId_fkey" FOREIGN KEY ("conversationId", "organizationId", "userId") REFERENCES "AssistantConversation"("id", "organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;


-- A conversation is private to the person having it, within the organization it was started in.
GRANT SELECT, INSERT ON "AssistantConversation", "AssistantMessage" TO keyline_app;
GRANT UPDATE ("updatedAt") ON "AssistantConversation" TO keyline_app;
ALTER TABLE "AssistantConversation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AssistantMessage" ENABLE ROW LEVEL SECURITY;

CREATE POLICY own ON "AssistantConversation"
  USING ("organizationId" = app_org_id() AND "userId" = app_user_id())
  WITH CHECK ("organizationId" = app_org_id() AND "userId" = app_user_id());
CREATE POLICY own_read ON "AssistantMessage" FOR SELECT
  USING ("organizationId" = app_org_id() AND "userId" = app_user_id());
CREATE POLICY own_insert ON "AssistantMessage" FOR INSERT
  WITH CHECK ("organizationId" = app_org_id() AND "userId" = app_user_id());
