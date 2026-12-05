-- « Supprimer mon compte » no longer deletes at once (Gabin, 2026-12-05): a deletion deleted and re-created the account
-- with the same address, its month's quota back to zero. The account stays open, the deletion can be cancelled, and
-- the worker deletes it and all its data on delete_at: the end of the subscription, or 30 days after the request at most.
CREATE TABLE IF NOT EXISTS account_deletions (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  delete_at timestamptz NOT NULL,
  -- How the request set the end of the subscription (stripe.ts SubscriptionEnd), to take it back on a cancel.
  subscription_end jsonb
);
CREATE INDEX IF NOT EXISTS account_deletions_due ON account_deletions (delete_at);
