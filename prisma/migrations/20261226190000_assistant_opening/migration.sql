-- What the assistant was told when the conversation began. The application may set it once and never
-- change it: there is no UPDATE grant on this column.
ALTER TABLE "AssistantConversation" ADD COLUMN "opening" JSONB;
