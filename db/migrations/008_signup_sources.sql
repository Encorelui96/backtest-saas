-- The campaign a new account came from (utm_source / utm_medium / utm_campaign of the link it arrived by), recorded once:
-- the admin page counts sign-ups, first tests and paying customers per campaign. No advertising identifier is kept.
CREATE TABLE IF NOT EXISTS signup_sources (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  source text NOT NULL,
  medium text,
  campaign text,
  created_at timestamptz NOT NULL DEFAULT now()
);
