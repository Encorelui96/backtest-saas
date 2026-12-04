import { describe, expect, it } from "vitest";
import { API_CSP, newNonce, oneLine, pageCsp } from "../csp";

describe("Content Security Policy", () => {
  it("draws a new, unguessable nonce for every page", () => {
    const a = newNonce();
    const b = newNonce();
    expect(a).not.toBe(b);
    expect(atob(a)).toHaveLength(16);
  });

  it("lets only the stamped scripts run in production, with no inline or eval escape", () => {
    const policy = pageCsp("abc", false);
    const scripts = policy.split("; ").find((d) => d.startsWith("script-src "))!;
    expect(scripts).toBe("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(policy).toContain("script-src-attr 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("report-uri /api/csp-report");
  });

  it("allows eval only for next dev", () => {
    expect(pageCsp("abc", true)).toContain("'strict-dynamic' 'unsafe-eval'");
  });

  it("gives the API nothing to run", () => {
    expect(API_CSP).toContain("default-src 'none'");
  });

  it("keeps a forged report on one line of log", () => {
    expect(oneLine("script-src\n[stripe] paiement reçu\r\u2028x", 60)).toBe("script-src [stripe] paiement reçu  x");
    expect(oneLine("a".repeat(500), 60)).toHaveLength(60);
  });
});
