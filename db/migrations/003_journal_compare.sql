-- Trading journal, step 4: the last comparison of a setup to the backtest of its strategy over the
-- same period. The backtest is kept like any other; deleting it only drops the link.
ALTER TABLE journal_setups ADD COLUMN IF NOT EXISTS compare_backtest_id text REFERENCES backtests (id) ON DELETE SET NULL;
ALTER TABLE journal_setups ADD COLUMN IF NOT EXISTS compared_at timestamptz;
