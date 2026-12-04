import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";

const call = (method: string, path: string, headers: Record<string, string>) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, { method, headers: { host: "localhost:3000", ...headers } }));

// NextResponse.next() carries this header; a refusal doesn't.
const passed = (res: Response) => res.headers.get("x-middleware-next") === "1";

describe("proxy (origin check)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("lets reads through, whatever their origin", () => {
    expect(passed(call("GET", "/api/me", { origin: "https://evil.example" }))).toBe(true);
  });

  it("lets a change through from the site's own pages", () => {
    expect(passed(call("POST", "/api/strategies", { origin: "http://localhost:3000" }))).toBe(true);
  });

  it("accepts the public address behind Render's proxy", () => {
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://backtest-lab.onrender.com");
    expect(passed(call("POST", "/api/strategies", { host: "10.0.0.5:10000", origin: "https://backtest-lab.onrender.com" }))).toBe(true);
  });

  it("refuses a change sent from another site", async () => {
    const res = call("DELETE", "/api/strategies/abc", { origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/Backtest Lab/);
  });

  it("refuses an opaque origin", () => {
    expect(call("POST", "/api/ai/parse", { origin: "null" }).status).toBe(403);
  });

  it("leaves requests without Origin and better-auth's routes alone", () => {
    expect(passed(call("POST", "/api/strategies", {}))).toBe(true);
    expect(passed(call("POST", "/api/auth/sign-in/email", { origin: "https://evil.example" }))).toBe(true);
  });
});

describe("proxy (language)", () => {
  it("serves the French share image at its own address", () => {
    expect(passed(call("GET", "/fr/opengraph-image", {}))).toBe(true);
  });

  it("still redirects the other /fr addresses", () => {
    const res = call("GET", "/fr/tarifs", {});
    expect(res.status).toBe(308);
    expect(new URL(res.headers.get("location") as string).pathname).toBe("/tarifs");
  });
});

describe("proxy (public address)", () => {
  const render = "backtest-lab.onrender.com";
  afterEach(() => vi.unstubAllEnvs());

  it("sends a page on Render's address to the public one, with its path and query", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://backtestlab.fr");
    const res = call("GET", "/connexion?mode=signup", { host: render });
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://backtestlab.fr/connexion?mode=signup");
  });

  it("reads the address behind Render's proxy", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://backtestlab.fr");
    expect(call("GET", "/tarifs", { host: "10.0.0.5:10000", "x-forwarded-host": render }).status).toBe(308);
  });

  it("leaves the API alone, for Render's health check", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://backtestlab.fr");
    expect(passed(call("GET", "/api/me", { host: render }))).toBe(true);
  });

  it("only moves page visits", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://backtestlab.fr");
    expect(call("POST", "/tarifs", { host: render }).status).not.toBe(308);
  });

  it("stays put on the public address", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://backtestlab.fr");
    expect(call("GET", "/tarifs", { host: "backtestlab.fr" }).status).not.toBe(308);
  });

  it("stays put while Render's address is the only one", () => {
    vi.stubEnv("BETTER_AUTH_URL", `https://${render}`);
    expect(call("GET", "/tarifs", { host: render }).status).not.toBe(308);
    vi.stubEnv("BETTER_AUTH_URL", "");
    expect(call("GET", "/tarifs", { host: render }).status).not.toBe(308);
  });
});

describe("proxy (phone app)", () => {
  const APP = { "user-agent": "Mozilla/5.0 (Linux; Android 14) BacktestLabApp" };

  it("keeps the offers out of the app, in its language", () => {
    const res = call("GET", "/tarifs", APP);
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location") as string).pathname).toBe("/");
    expect(new URL(call("GET", "/en/questions?x=1", APP).headers.get("location") as string).pathname).toBe("/en");
  });

  it("leaves the app's other pages and every browser alone", () => {
    expect(call("GET", "/strategies/new", APP).status).not.toBe(307);
    expect(call("GET", "/tarifs", { "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130.0" }).status).not.toBe(307);
  });
});

describe("proxy (Content Security Policy)", () => {
  const nonceOf = (policy: string | null) => /'nonce-([^']+)'/.exec(policy ?? "")?.[1];

  it("gives each page its own nonce, in the answer and in the request Next.js renders", () => {
    const a = call("GET", "/tarifs", {});
    const b = call("GET", "/tarifs", {});
    const nonce = nonceOf(a.headers.get("content-security-policy"));
    expect(nonce).toBeTruthy();
    expect(nonce).not.toBe(nonceOf(b.headers.get("content-security-policy")));
    // NextResponse.rewrite/next pass the request's new headers to the page in x-middleware-request-*.
    expect(a.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(nonceOf(a.headers.get("x-middleware-request-content-security-policy"))).toBe(nonce);
  });

  it("covers the English pages too", () => {
    expect(nonceOf(call("GET", "/en/tarifs", {}).headers.get("content-security-policy"))).toBeTruthy();
  });

  it("lets the browser's reports through without an Origin check", () => {
    expect(passed(call("POST", "/api/csp-report", { origin: "null" }))).toBe(true);
  });
});

describe("proxy (MCP and OAuth)", () => {
  it("lets AI clients call the MCP server and OAuth's token and registration, from any origin", () => {
    for (const path of ["/api/mcp", "/api/oauth/token", "/api/oauth/register"]) expect(passed(call("POST", path, { origin: "https://claude.ai" })), path).toBe(true);
  });

  it("keeps the Origin check on the user's answer, which rides on the session cookie", () => {
    expect(call("POST", "/api/oauth/authorize", { origin: "https://evil.example" }).status).toBe(403);
  });

  it("serves the OAuth metadata at the standard addresses, outside the language pages", () => {
    const rewritten = (path: string) => call("GET", path, {}).headers.get("x-middleware-rewrite");
    expect(rewritten("/.well-known/oauth-authorization-server")).toBe("http://localhost:3000/api/oauth/metadata");
    expect(rewritten("/.well-known/oauth-protected-resource/api/mcp")).toBe("http://localhost:3000/api/oauth/resource");
    expect(rewritten("/.well-known/oauth-protected-resource")).toBe("http://localhost:3000/api/oauth/resource");
  });
});
