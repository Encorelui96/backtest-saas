-- The language an AI connected through the MCP server speaks with the user (src/lib/mcp-lang.ts): set when they
-- click « Autoriser », from their browser's time zone, carried by the one-time code to the connection, and kept for
-- it. Connections made before this: French.
ALTER TABLE oauth_codes ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'fr';
ALTER TABLE oauth_grants ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'fr';
