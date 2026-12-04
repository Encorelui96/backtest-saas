-- What an AI connected through the MCP server prepared for an account (src/lib/server/mcp-plans.ts): the tests of
-- one batch, summarized to the user before anything runs. launch_backtests only takes the id of a plan, so nothing
-- is queued without this step. `tests` holds each test's strategy and settings, then its job and its results.
CREATE TABLE IF NOT EXISTS mcp_plans (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  tests jsonb NOT NULL,
  lang text NOT NULL DEFAULT 'fr',
  created_at timestamptz NOT NULL DEFAULT now(),
  -- A plan left aside is forgotten after a day; its backtests stay in the account like any other.
  expires_at timestamptz NOT NULL,
  -- The first launch_backtests: the user said yes to the summary.
  confirmed_at timestamptz,
  -- Held by the call that is queueing the plan's tests, so two calls at once can't queue the same test twice.
  busy_until timestamptz
);
CREATE INDEX IF NOT EXISTS mcp_plans_by_user ON mcp_plans (user_id, created_at DESC);
