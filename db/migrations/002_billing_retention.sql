-- The bonus offered on the cancellation page (src/lib/billing-rules.ts), taken at most once per account and mode.
CREATE TABLE IF NOT EXISTS retention_offers (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  livemode boolean NOT NULL,
  stripe_subscription_id text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, livemode)
);

-- Each cancellation notified from the site: the proof it was received, its end date, and the optional reasons given.
CREATE TABLE IF NOT EXISTS cancellations (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  livemode boolean NOT NULL,
  stripe_subscription_id text NOT NULL,
  plan text NOT NULL,
  billing text NOT NULL,
  ends_at timestamptz,
  reasons text[] NOT NULL DEFAULT '{}',
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cancellations_by_user ON cancellations (user_id);
