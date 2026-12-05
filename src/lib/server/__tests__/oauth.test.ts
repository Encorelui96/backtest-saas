import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn(async () => []), queryOne: vi.fn(async () => null), newId: () => "grant1" }));

const db = await import("../db");
const { checkAuthorizeRequest, exchange, OAuthError, pkceMatches, registerClient, sha256, validRedirectUri } = await import("../oauth");

const verifier = "a".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const client = { id: "btl_1", name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] };

afterEach(() => {
  vi.mocked(db.query).mockReset().mockResolvedValue([]);
  vi.mocked(db.queryOne).mockReset().mockResolvedValue(null);
});

describe("OAuth: return addresses and PKCE", () => {
  it("accepts https, and http only on the user's own machine", () => {
    expect(validRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(validRedirectUri("http://localhost:6274/callback")).toBe(true);
    expect(validRedirectUri("http://127.0.0.1:33418/cb")).toBe(true);
    expect(validRedirectUri("http://evil.example/cb")).toBe(false);
    expect(validRedirectUri("cursor://anysphere.cursor-retrieval/oauth/user-backtestlab/callback")).toBe(true);
    expect(validRedirectUri("javascript:alert(1)")).toBe(false);
    expect(validRedirectUri("data:text/html,hi")).toBe(false);
    expect(validRedirectUri("file:///etc/passwd")).toBe(false);
    expect(validRedirectUri("https://a.example/cb#frag")).toBe(false);
    expect(validRedirectUri("https://user:pw@a.example/cb")).toBe(false);
    expect(validRedirectUri(42)).toBe(false);
  });

  it("checks the code verifier against the S256 challenge", () => {
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches("b".repeat(43), challenge)).toBe(false);
    expect(pkceMatches("short", challenge)).toBe(false);
    expect(pkceMatches(undefined, challenge)).toBe(false);
  });

  it("refuses to register an app without a valid return address", async () => {
    await expect(registerClient({ redirect_uris: ["http://evil.example/cb"] })).rejects.toBeInstanceOf(OAuthError);
    await expect(registerClient({})).rejects.toBeInstanceOf(OAuthError);
    const ok = await registerClient({ client_name: "Claude", redirect_uris: client.redirect_uris });
    expect(ok.token_endpoint_auth_method).toBe("none");
    expect(ok.client_id).toMatch(/^btl_[0-9a-f]{32}$/);
  });
});

describe("OAuth: the authorization request", () => {
  const ask = (over: Record<string, unknown> = {}) => ({
    client_id: client.id,
    redirect_uri: client.redirect_uris[0],
    response_type: "code",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "xyz",
    ...over,
  });

  it("shows on the page, without redirecting, a problem with an unknown app or return address", async () => {
    expect(await checkAuthorizeRequest(ask())).toMatchObject({ redirect: null });
    vi.mocked(db.queryOne).mockResolvedValue(client as never);
    expect(await checkAuthorizeRequest(ask({ redirect_uri: "https://evil.example/cb" }))).toMatchObject({ redirect: null });
  });

  it("sends other problems back to the app, and asks for PKCE", async () => {
    vi.mocked(db.queryOne).mockResolvedValue(client as never);
    const r = await checkAuthorizeRequest(ask({ code_challenge: undefined }));
    expect("redirect" in r && r.redirect).toMatch(/^https:\/\/claude\.ai\/api\/mcp\/auth_callback\?error=invalid_request/);
    expect("redirect" in r && r.redirect).toContain("state=xyz");
    expect(await checkAuthorizeRequest(ask())).toMatchObject({ request: { redirectUri: client.redirect_uris[0], codeChallenge: challenge, state: "xyz" } });
  });
});

describe("OAuth: tokens", () => {
  const code = { client_id: client.id, user_id: "u1", redirect_uri: client.redirect_uris[0], code_challenge: challenge, lang: "en", live: true };

  it("trades a live code once, with its verifier, for an access and a refresh token", async () => {
    vi.mocked(db.queryOne).mockResolvedValue(code as never);
    const t = await exchange({ grant_type: "authorization_code", code: "btl_code_x", client_id: client.id, redirect_uri: client.redirect_uris[0], code_verifier: verifier });
    expect(t.token_type).toBe("Bearer");
    expect(t.access_token).toMatch(/^btl_at_/);
    expect(t.refresh_token).toMatch(/^btl_rt_/);
    expect(vi.mocked(db.queryOne).mock.calls[0][0]).toMatch(/^DELETE FROM oauth_codes/);
    expect(vi.mocked(db.queryOne).mock.calls[0][1]).toEqual([sha256("btl_code_x")]);
    // Only hashes are stored.
    const insert = vi.mocked(db.query).mock.calls.find(([sql]) => String(sql).includes("INSERT INTO oauth_grants"))!;
    expect(insert[1]).toContain(sha256(t.access_token));
    expect(insert[1]).not.toContain(t.access_token);
    // The language set at « Autoriser » goes from the code to the connection.
    expect(String(insert[0])).toMatch(/lang\)/);
    expect(insert[1]).toContain("en");
  });

  it("refuses a used, expired or stolen code", async () => {
    const base = { grant_type: "authorization_code", code: "c", client_id: client.id, code_verifier: verifier };
    await expect(exchange(base)).rejects.toMatchObject({ error: "invalid_grant" });
    vi.mocked(db.queryOne).mockResolvedValue({ ...code, live: false } as never);
    await expect(exchange(base)).rejects.toMatchObject({ error: "invalid_grant" });
    vi.mocked(db.queryOne).mockResolvedValue(code as never);
    await expect(exchange({ ...base, client_id: "btl_other" })).rejects.toMatchObject({ error: "invalid_grant" });
    await expect(exchange({ ...base, code_verifier: "b".repeat(43) })).rejects.toMatchObject({ error: "invalid_grant" });
    await expect(exchange({ ...base, redirect_uri: "https://evil.example/cb" })).rejects.toMatchObject({ error: "invalid_grant" });
  });

  it("renews both tokens with a refresh token, and refuses an unknown one", async () => {
    await expect(exchange({ grant_type: "refresh_token", refresh_token: "btl_rt_x", client_id: client.id })).rejects.toMatchObject({ error: "invalid_grant" });
    vi.mocked(db.queryOne).mockResolvedValue({ id: "grant1" } as never);
    const t = await exchange({ grant_type: "refresh_token", refresh_token: "btl_rt_x", client_id: client.id });
    expect(t.refresh_token).not.toBe("btl_rt_x");
    await expect(exchange({ grant_type: "password" })).rejects.toMatchObject({ error: "unsupported_grant_type" });
  });
});
