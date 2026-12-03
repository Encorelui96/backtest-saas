-- Parameter optimization checked by walk-forward (Pro plan): the settings asked and the result, per backtest.
-- Deleted with its backtest (housekeeping keeps the newest 200 reports per account, see housekeeping.ts).
CREATE TABLE IF NOT EXISTS walk_forwards (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  backtest_id text NOT NULL REFERENCES backtests(id) ON DELETE CASCADE,
  settings jsonb NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS walk_forwards_by_backtest ON walk_forwards (backtest_id, created_at DESC);
