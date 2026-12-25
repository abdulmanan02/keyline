ALTER TABLE "AssistantConversation" ADD COLUMN "pendingSeq" INTEGER;
GRANT UPDATE ("pendingSeq") ON "AssistantConversation" TO keyline_app;
