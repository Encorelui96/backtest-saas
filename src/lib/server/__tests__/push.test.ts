import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const db = vi.hoisted(() => ({ query: vi.fn(async (..._args: unknown[]) => [] as unknown[]), queryOne: vi.fn(async (..._args: unknown[]) => null) }));
vi.mock("../db", () => db);

import { TOKEN_RE, pushEnabled, pushToUser } from "../push";

describe("push notifications", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sends nothing and reads nothing without the APNs key", async () => {
    vi.stubEnv("APNS_KEY_ID", "");
    vi.stubEnv("APNS_TEAM_ID", "");
    vi.stubEnv("APNS_PRIVATE_KEY", "");
    expect(pushEnabled()).toBe(false);
    expect(await pushToUser("u1", () => ({ title: "Titre", body: "Texte" }))).toBe(0);
    expect(db.query).not.toHaveBeenCalled();
  });

  it("needs the three variables", () => {
    vi.stubEnv("APNS_KEY_ID", "ABC123");
    vi.stubEnv("APNS_TEAM_ID", "TEAM");
    vi.stubEnv("APNS_PRIVATE_KEY", "");
    expect(pushEnabled()).toBe(false);
    vi.stubEnv("APNS_PRIVATE_KEY", "-----BEGIN PRIVATE KEY-----");
    expect(pushEnabled()).toBe(true);
  });

  it("accepts Apple device tokens only", () => {
    expect(TOKEN_RE.test("a1".repeat(32))).toBe(true);
    expect(TOKEN_RE.test("a".repeat(63))).toBe(false);
    expect(TOKEN_RE.test("not-a-token")).toBe(false);
  });
});
