import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { emailOfLink, requiresCode } = await import("../two-factor-link");

const accounts = (users: Record<string, { twoFactorEnabled?: boolean | null }>, links: Record<string, string> = {}) => ({
  findUserByEmail: vi.fn(async (email: string) => (users[email] ? { user: users[email] } : null)),
  findVerificationValue: vi.fn(async (id: string) => (links[id] ? { value: links[id] } : null)),
});

describe("e-mail sign-in link and the 6-digit code", () => {
  it("closes the link to an account that turned the code on, whatever the case of the address", async () => {
    const a = accounts({ "gabin@example.fr": { twoFactorEnabled: true } });
    expect(await requiresCode(a, "Gabin@Example.fr")).toBe(true);
  });

  it("leaves it open to an account without the code, and to an address with no account", async () => {
    const a = accounts({ "a@example.fr": { twoFactorEnabled: false }, "b@example.fr": { twoFactorEnabled: null } });
    expect(await requiresCode(a, "a@example.fr")).toBe(false);
    expect(await requiresCode(a, "b@example.fr")).toBe(false);
    expect(await requiresCode(a, "nobody@example.fr")).toBe(false);
  });

  it("reads the address a link was sent to, without using the link up", async () => {
    const a = accounts({}, { "magic-link:tok123": JSON.stringify({ type: "magic-link", email: "gabin@example.fr" }) });
    expect(await emailOfLink(a, "tok123")).toBe("gabin@example.fr");
    expect(a.findVerificationValue).toHaveBeenCalledWith("magic-link:tok123");
  });

  it("knows no address for an unknown, missing or broken link", async () => {
    const a = accounts({}, { "magic-link:broken": "{not json" });
    expect(await emailOfLink(a, "unknown")).toBeNull();
    expect(await emailOfLink(a, undefined)).toBeNull();
    expect(await emailOfLink(a, "")).toBeNull();
    expect(await emailOfLink(a, "broken")).toBeNull();
  });
});
