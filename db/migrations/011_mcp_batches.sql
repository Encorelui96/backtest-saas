-- Batches launched by an AI (mcp_plans, src/lib/server/mcp-batch.ts) now run to their end on the server: the worker
-- queues the waiting tests as places free up, and sends one summary e-mail once every test is over.
-- finished_at: when the last test ended; the e-mail leaves with it, once.
ALTER TABLE mcp_plans ADD COLUMN IF NOT EXISTS finished_at timestamptz;
CREATE INDEX IF NOT EXISTS mcp_plans_open ON mcp_plans (confirmed_at) WHERE confirmed_at IS NOT NULL AND finished_at IS NULL;
-- Batches launched before this: left to the AI as before, no e-mail.
UPDATE mcp_plans SET finished_at = now() WHERE confirmed_at IS NOT NULL AND finished_at IS NULL;

-- The e-mail at the end of a batch, apart from the one at the end of a long test (null: on).
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS batch_emails boolean;
