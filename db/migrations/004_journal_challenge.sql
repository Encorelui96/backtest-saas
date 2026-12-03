-- Trading journal, step 5: the rules of a prop firm challenge followed on a journal account (kind
-- "challenge"): target, daily and total loss limits, minimum days, daily reset. See src/lib/journal-challenge.ts.
ALTER TABLE journal_accounts ADD COLUMN IF NOT EXISTS challenge jsonb;
