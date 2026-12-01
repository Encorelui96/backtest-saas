-- Request counts per minute (src/lib/server/rate-limit.ts), shared by every web instance.
-- The key is a route plus an account id, or a keyed hash of the visitor's address: never the address itself.
-- Rows are deleted a few minutes after their window ends.
CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count integer NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_by_start ON rate_limits (window_start);
