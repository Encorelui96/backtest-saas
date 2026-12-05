import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { newId, query, queryOne } from "./db";
import { SITE_URL } from "../site";
import type { SessionUser } from "./auth";
import { hasLang, type Lang } from "../i18n";

/**
 * The OAuth 2.1 server that lets an AI (Claude, ChatGPT, or any client of the MCP standard) act for an
 * account on the MCP server (/api/mcp). The shape the MCP specification asks for:
 *   - the AI learns where to sign in from the two metadata documents (/.well-known/…, rewritten by proxy.ts);
 *   - it registers itself (dynamic client registration): a public client, without secret;
 *   - it sends the user to the "Autoriser" page with a PKCE challenge; the user, signed in on the site, accepts;
 *   - it trades the one-time code for an access token (1 hour) and a refresh token (30 days, renewed at each use).
 * Codes and tokens are stored as SHA-256 hashes. Mon compte lists the connections and can cut each one.
 */

export const MCP_PATH = "/api/mcp";
export const AUTHORIZE_PAGE = "/autoriser-ia";
export const SCOPE = "backtests";

const CODE_SECONDS = 600;
export const ACCESS_SECONDS = 3600;
const REFRESH_DAYS = 30;

export const mcpUrl = () => `${SITE_URL}${MCP_PATH}`;
export const resourceMetadataUrl = () => `${SITE_URL}/.well-known/oauth-protected-resource${MCP_PATH}`;

/** RFC 8414: where to register, send the user, and get tokens. */
export function serverMetadata() {
  return {
    issuer: SITE_URL,
    authorization_endpoint: `${SITE_URL}${AUTHORIZE_PAGE}`,
    token_endpoint: `${SITE_URL}/api/oauth/token`,
    registration_endpoint: `${SITE_URL}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
  };
}

/** RFC 9728: the MCP server, and the server that hands out its tokens. */
export function resourceMetadata() {
  return {
    resource: mcpUrl(),
    authorization_servers: [SITE_URL],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Backtest Lab",
  };
}

/** An error in OAuth's own words (RFC 6749 §5.2): `error` is one of its codes, `description` for people. */
export class OAuthError extends Error {
  constructor(
    readonly error: string,
    readonly description: string,
    readonly status = 400,
  ) {
    super(description);
  }

  json() {
    return Response.json({ error: this.error, error_description: this.description }, { status: this.status, headers: OPEN_CORS });
  }
}

/** The OAuth and MCP routes use no cookie: any page or app may call them, with a token or nothing. */
export const OPEN_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = (prefix: string) => `${prefix}_${randomBytes(32).toString("base64url")}`;

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The editors that get the code back on their own address (RFC 8252 §7.1): Cursor and VS Code, connected with the copied address. */
const APP_SCHEMES = new Set(["cursor:", "vscode:", "vscode-insiders:"]);

/**
 * Where an app may get the code back: an https address, http on the user's own machine (RFC 8252), or an editor's
 * own scheme; never with a fragment or a password, never javascript:, data: or file:.
 */
export function validRedirectUri(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 500) return false;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === "https:" || APP_SCHEMES.has(url.protocol)) return true;
  return url.protocol === "http:" && LOOPBACK.has(url.hostname);
}

/** PKCE (RFC 7636, S256 only): the verifier the app sends with the code must hash to the challenge it sent first. */
export function pkceMatches(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== "string" || !/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const computed = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const expected = Buffer.from(challenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}

/* ---------- Registration ---------- */

export interface Client {
  id: string;
  name: string;
  redirectUris: string[];
}

/** RFC 7591. Every app is registered as a public client: it proves itself with PKCE, never with a secret. */
export async function registerClient(body: unknown) {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every(validRedirectUri)) {
    throw new OAuthError("invalid_redirect_uri", "redirect_uris must be https addresses (or http on localhost, or an editor's own scheme), 1 to 10 of them.");
  }
  const name = typeof b.client_name === "string" && b.client_name.trim() ? b.client_name.trim().slice(0, 80) : "Application";
  const id = `btl_${randomBytes(16).toString("hex")}`;
  await query("INSERT INTO oauth_clients (id, name, redirect_uris) VALUES ($1, $2, $3)", [id, name, uris]);
  purgeExpired();
  return {
    client_id: id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

export async function getClient(id: unknown): Promise<Client | null> {
  if (typeof id !== "string" || id.length > 100) return null;
  const r = await queryOne<{ id: string; name: string; redirect_uris: string[] }>("SELECT id, name, redirect_uris FROM oauth_clients WHERE id = $1", [id]);
  return r && { id: r.id, name: r.name, redirectUris: r.redirect_uris };
}

/* ---------- Authorization ---------- */

export interface AuthorizeRequest {
  client: Client;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
}

/**
 * Checks what an app asks on the "Autoriser" page. Until the app and its return address are known, a problem is
 * shown on the page (`redirect` null): sending it to an unchecked address would bounce visitors anywhere. After,
 * the app gets it back at its address, as OAuth says.
 */
export async function checkAuthorizeRequest(p: Record<string, unknown>): Promise<{ request: AuthorizeRequest } | { problem: string; redirect: string | null }> {
  const client = await getClient(p.client_id);
  if (!client) return { problem: "Cette application n'est pas enregistrée : relance la connexion depuis ton IA.", redirect: null };
  const redirectUri = typeof p.redirect_uri === "string" ? p.redirect_uri : client.redirectUris.length === 1 ? client.redirectUris[0] : null;
  if (!redirectUri || !client.redirectUris.includes(redirectUri)) return { problem: "L'adresse de retour de cette application ne correspond pas à son enregistrement.", redirect: null };
  const state = typeof p.state === "string" ? p.state.slice(0, 500) : null;
  const back = (error: string, description: string) => ({ problem: description, redirect: withParams(redirectUri, { error, error_description: description, state }) });
  if (p.response_type !== "code") return back("unsupported_response_type", "Only response_type=code is supported.");
  if (p.code_challenge_method !== "S256" || typeof p.code_challenge !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge)) {
    return back("invalid_request", "A PKCE code_challenge with code_challenge_method=S256 is required.");
  }
  return { request: { client, redirectUri, codeChallenge: p.code_challenge, state } };
}

/** The app's return address with `params` added (null ones left out), plus `iss` (RFC 9207). */
export function withParams(uri: string, params: Record<string, string | null>): string {
  const url = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== null) url.searchParams.set(k, v);
  url.searchParams.set("iss", SITE_URL);
  return url.toString();
}

/** The user accepted: a one-time code, sent back to the app's address. It carries the language the AI will speak (mcp-lang.ts). */
export async function issueCode(userId: string, r: AuthorizeRequest, lang: Lang): Promise<string> {
  const code = secret("btl_code");
  await query(
    "INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, lang, expires_at) VALUES ($1, $2, $3, $4, $5, $6, now() + $7::int * interval '1 second')",
    [sha256(code), r.client.id, userId, r.redirectUri, r.codeChallenge, lang, CODE_SECONDS],
  );
  return withParams(r.redirectUri, { code, state: r.state });
}

/* ---------- Tokens ---------- */

interface Tokens {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const fresh = () => ({ access: secret("btl_at"), refresh: secret("btl_rt") });

function tokens(t: { access: string; refresh: string }): Tokens {
  return { access_token: t.access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: t.refresh, scope: SCOPE };
}

const str = (v: unknown) => (typeof v === "string" && v.length <= 2000 ? v : null);

/** The token endpoint (RFC 6749 §4.1.3 and §6): a code for a new connection, or a refresh token for new tokens. */
export async function exchange(p: Record<string, unknown>): Promise<Tokens> {
  const clientId = str(p.client_id);
  if (p.grant_type === "authorization_code") {
    const code = str(p.code);
    if (!code || !clientId) throw new OAuthError("invalid_request", "code and client_id are required.");
    // Deleted as it is read: a code works once, even when two requests race.
    const row = await queryOne<{ client_id: string; user_id: string; redirect_uri: string; code_challenge: string; lang: string; live: boolean }>(
      "DELETE FROM oauth_codes WHERE code_hash = $1 RETURNING client_id, user_id, redirect_uri, code_challenge, lang, expires_at > now() AS live",
      [sha256(code)],
    );
    if (!row || !row.live || row.client_id !== clientId) throw new OAuthError("invalid_grant", "The code is unknown, used or expired.");
    if (p.redirect_uri !== undefined && p.redirect_uri !== row.redirect_uri) throw new OAuthError("invalid_grant", "redirect_uri differs from the one of the authorization.");
    if (!pkceMatches(p.code_verifier, row.code_challenge)) throw new OAuthError("invalid_grant", "code_verifier doesn't match the code_challenge.");
    const t = fresh();
    await query(
      `INSERT INTO oauth_grants (id, client_id, user_id, access_hash, access_expires_at, refresh_hash, refresh_expires_at, lang)
       VALUES ($1, $2, $3, $4, now() + $5::int * interval '1 second', $6, now() + $7::int * interval '1 day', $8)`,
      [newId(), row.client_id, row.user_id, sha256(t.access), ACCESS_SECONDS, sha256(t.refresh), REFRESH_DAYS, hasLang(row.lang) ? row.lang : "fr"],
    );
    return tokens(t);
  }
  if (p.grant_type === "refresh_token") {
    const refresh = str(p.refresh_token);
    if (!refresh || !clientId) throw new OAuthError("invalid_request", "refresh_token and client_id are required.");
    const t = fresh();
    // Renewed at each use: the old refresh token stops working.
    const row = await queryOne<{ id: string }>(
      `UPDATE oauth_grants SET access_hash = $3, access_expires_at = now() + $4::int * interval '1 second',
         refresh_hash = $5, refresh_expires_at = now() + $6::int * interval '1 day'
       WHERE refresh_hash = $1 AND client_id = $2 AND refresh_expires_at > now() RETURNING id`,
      [sha256(refresh), clientId, sha256(t.access), ACCESS_SECONDS, sha256(t.refresh), REFRESH_DAYS],
    );
    if (!row) throw new OAuthError("invalid_grant", "The refresh token is unknown, expired or disconnected.");
    return tokens(t);
  }
  throw new OAuthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token.");
}

/** The account an access token acts for and the language set for its connection, or null (unknown, expired, disconnected). */
export async function connectionOfToken(token: string): Promise<{ user: SessionUser; lang: Lang } | null> {
  const r = await queryOne<{ grant_id: string; id: string; email: string; name: string; email_verified: boolean; lang: string; stale: boolean }>(
    `SELECT g.id AS grant_id, u.id, u.email, u.name, u."emailVerified" AS email_verified, g.lang,
       (g.last_used_at IS NULL OR g.last_used_at < now() - interval '5 minutes') AS stale
     FROM oauth_grants g JOIN "user" u ON u.id = g.user_id
     WHERE g.access_hash = $1 AND g.access_expires_at > now()`,
    [sha256(token)],
  );
  if (!r) return null;
  // "Last used" for Mon compte, written at most every 5 minutes.
  if (r.stale) query("UPDATE oauth_grants SET last_used_at = now() WHERE id = $1", [r.grant_id]).catch(() => undefined);
  return { user: { id: r.id, email: r.email, name: r.name, emailVerified: r.email_verified }, lang: hasLang(r.lang) ? r.lang : "fr" };
}

/** The token of an `Authorization: Bearer …` header. */
export function bearerOf(headers: Headers): string | null {
  const m = headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  return m ? m[1] : null;
}

/* ---------- Mon compte ---------- */

export interface Connection {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
}

export async function listConnections(userId: string): Promise<Connection[]> {
  const rows = await query<{ id: string; name: string; created_at: Date; last_used_at: Date | null }>(
    `SELECT g.id, c.name, g.created_at, g.last_used_at FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id
     WHERE g.user_id = $1 AND g.refresh_expires_at > now() ORDER BY g.created_at DESC`,
    [userId],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at.getTime(), lastUsedAt: r.last_used_at?.getTime() ?? null }));
}

/** Cuts a connection at once: its access and refresh tokens stop working. */
export async function revokeConnection(userId: string, id: string): Promise<boolean> {
  return (await query("DELETE FROM oauth_grants WHERE id = $1 AND user_id = $2 RETURNING id", [id, userId])).length > 0;
}

/* ---------- Housekeeping ---------- */

let lastPurge = 0;

/**
 * At most once an hour per process: expired codes and connections go, and apps that registered a day ago
 * without ever being authorized (registration needs no account, so a script could pile them up).
 */
export function purgeExpired(now = Date.now()) {
  if (now - lastPurge < 3_600_000) return;
  lastPurge = now;
  (async () => {
    await query("DELETE FROM oauth_codes WHERE expires_at < now()");
    await query("DELETE FROM oauth_grants WHERE refresh_expires_at < now()");
    await query(
      `DELETE FROM oauth_clients c WHERE c.created_at < now() - interval '1 day'
         AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = c.id)
         AND NOT EXISTS (SELECT 1 FROM oauth_codes o WHERE o.client_id = c.id)`,
    );
  })().catch((e) => console.error("[oauth] ménage impossible", e));
}
