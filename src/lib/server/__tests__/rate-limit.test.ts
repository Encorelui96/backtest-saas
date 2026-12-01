import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// A stand-in for the rate_limits table that follows the SQL in hit(): a new window once the last one is over.
const table = new Map<string, { start: number; count: number }>();
const keys: string[] = [];
vi.mock("../db", () => ({
  query: vi.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.startsWith("DELETE")) return [];
    const [key, windowSeconds] = params as [string, number];
    keys.push(key);
    const now = Date.now();
    const row = table.get(key);
    const next = !row || row.start <= now - windowSeconds * 1000 ? { start: now, count: 1 } : { start: row.start, count: row.count + 1 };
    table.set(key, next);
    return [{ count: next.count, start: String(next.start) }];
  }),
}));

import { authRateLimitStorage, clientIp, hashed, limitPerMinute, limitVisitor } from "../rate-limit";
import { QuotaError } from "../quotas";

beforeEach(() => {
  table.clear();
  keys.length = 0;
});
afterEach(() => vi.useRealTimers());

describe("limitPerMinute", () => {
  it("refuses the request over the limit, then lets it through the next minute", async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 3; i++) await limitPerMinute("u1", "test", 3);
    await expect(limitPerMinute("u1", "test", 3)).rejects.toThrow(QuotaError);
    vi.advanceTimersByTime(60_000);
    await expect(limitPerMinute("u1", "test", 3)).resolves.toBeUndefined();
  });

  it("counts each account and each route apart", async () => {
    for (let i = 0; i < 2; i++) await limitPerMinute("u2", "a", 2);
    await expect(limitPerMinute("u3", "a", 2)).resolves.toBeUndefined();
    await expect(limitPerMinute("u2", "b", 2)).resolves.toBeUndefined();
    await expect(limitPerMinute("u2", "a", 2)).rejects.toThrow(QuotaError);
  });
});

describe("limitVisitor", () => {
  const from = (ip: string) => new Headers({ "cf-connecting-ip": ip });

  it("counts each visitor address apart", async () => {
    for (let i = 0; i < 2; i++) await limitVisitor(from("203.0.113.1"), "public", 2);
    await expect(limitVisitor(from("203.0.113.2"), "public", 2)).resolves.toBeUndefined();
    await expect(limitVisitor(from("203.0.113.1"), "public", 2)).rejects.toThrow(QuotaError);
  });

  it("never stores the visitor's address in clear", async () => {
    await limitVisitor(from("203.0.113.9"), "public", 2);
    expect(keys.some((k) => k.includes("203.0.113.9"))).toBe(false);
    expect(keys).toContain(`public:ip:${hashed("203.0.113.9")}`);
    expect(hashed("203.0.113.9")).not.toBe(hashed("203.0.113.8"));
  });

  it("reads the visitor's address from the proxy headers, the first address of a list", () => {
    expect(clientIp(from("203.0.113.3"))).toBe("203.0.113.3");
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.4, 10.0.0.1" }))).toBe("203.0.113.4");
    expect(clientIp(new Headers())).toBe("inconnue");
  });
});

describe("sign-in limits (better-auth's storage)", () => {
  it("allows max attempts per window, then says how long to wait", async () => {
    vi.useFakeTimers();
    const rule = { window: 60, max: 5 };
    for (let i = 0; i < 5; i++) expect(await authRateLimitStorage.consume("203.0.113.5/sign-in/email", rule)).toEqual({ allowed: true, retryAfter: null });
    vi.advanceTimersByTime(20_000);
    expect(await authRateLimitStorage.consume("203.0.113.5/sign-in/email", rule)).toEqual({ allowed: false, retryAfter: 40 });
    vi.advanceTimersByTime(40_000);
    expect((await authRateLimitStorage.consume("203.0.113.5/sign-in/email", rule)).allowed).toBe(true);
  });

  it("hashes better-auth's key, which holds the address", async () => {
    await authRateLimitStorage.consume("203.0.113.6/sign-in/email", { window: 60, max: 5 });
    expect(keys).toEqual([`auth:${hashed("203.0.113.6/sign-in/email")}`]);
  });
});
