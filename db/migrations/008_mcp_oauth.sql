-- An AI (Claude, ChatGPT…) connected to an account through the MCP server, with OAuth 2.1 (src/lib/server/oauth.ts).
-- Tokens and codes are stored as SHA-256 hashes: the table alone can't be used to act for anyone.

-- The apps that registered themselves (dynamic client registration): public clients, no secret.
CREATE TABLE IF NOT EXISTS oauth_clients (
  id text PRIMARY KEY,
  name text NOT NULL,
  redirect_uris text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A user's "Autoriser": single use, valid 10 minutes, bound to the app, its return address and its PKCE challenge.
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash text PRIMARY KEY,
  client_id text NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,
  expires_at timestamptz NOT NULL
);

-- One connection: what Mon compte lists and can disconnect. Its access token lives 1 hour, its refresh token 30 days (renewed at each use).
CREATE TABLE IF NOT EXISTS oauth_grants (
  id text PRIMARY KEY,
  client_id text NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  access_hash text NOT NULL UNIQUE,
  access_expires_at timestamptz NOT NULL,
  refresh_hash text NOT NULL UNIQUE,
  refresh_expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX IF NOT EXISTS oauth_grants_by_user ON oauth_grants (user_id, created_at DESC);
