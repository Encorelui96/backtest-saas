import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** account_deletions in memory, and the statements sent to delete an account. */
const db = vi.hoisted(() => {
  const rows = new Map<string, { delete_at: Date; subscription_end: unknown }>();
  const deleted: string[][] = [];
  return {
    rows,
    deleted,
    queryOne: vi.fn(async (text: string, params: unknown[] = []) => {
      const id = String(params[0]);
      if (text.startsWith("SELECT delete_at")) return rows.has(id) ? { delete_at: rows.get(id)!.delete_at } : null;
      if (text.startsWith("SELECT subscription_end")) return rows.has(id) ? { subscription_end: rows.get(id)!.subscription_end } : null;
      if (text.startsWith("INSERT INTO account_deletions")) {
        if (rows.has(id)) return null;
        rows.set(id, { delete_at: params[1] as Date, subscription_end: params[2] ? JSON.parse(String(params[2])) : null });
        return { delete_at: params[1] };
      }
      return null;
    }),
    query: vi.fn(async (text: string, params: unknown[] = []) => {
      if (text.startsWith("DELETE FROM account_deletions")) rows.delete(String(params[0]));
      if (text.startsWith("SELECT user_id FROM account_deletions")) {
        return [...rows].filter(([, r]) => r.delete_at <= (params[0] as Date)).map(([user_id]) => ({ user_id }));
      }
      return [];
    }),
    transaction: vi.fn(async (fn: (client: unknown) => Promise<unknown>) => {
      const statements: string[] = [];
      const client = {
        query: async (text: string, params: unknown[] = []) => {
          statements.push(text);
          if (text.startsWith(`DELETE FROM "user"`)) rows.delete(String(params[0]));
          return { rows: text.includes("to_regclass") ? [{ present: true }] : [] };
        },
      };
      const out = await fn(client);
      deleted.push(statements);
      return out;
    }),
  };
});
vi.mock("../db", () => db);

const stripe = vi.hoisted(() => ({
  subscriptionOf: vi.fn(async (): Promise<null | { periodEnd: string }> => null),
  endSubscriptionBy: vi.fn(async (): Promise<null | { id: string; how: string; wasEnding: boolean }> => null),
  restoreSubscription: vi.fn(async () => undefined),
  cancelSubscriptionsOf: vi.fn(async () => undefined),
  siteUrl: () => "https://backtestlab.fr",
  StripeError: class extends Error {},
}));
vi.mock("../stripe", () => stripe);
vi.mock("../admin-alert", () => ({ alertAdmins: vi.fn() }));
const send = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => ({ error: null as { message: string } | null })));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const { cancelDeletion, deleteDueAccounts, deletionDate, deletionOf, scheduleDeletion } = await import("../account-deletion");
const { alertAdmins } = await import("../admin-alert");

const NOW = new Date("2026-12-05T15:00:00Z");
const DAY = 86_400_000;
const user = { id: "u1", email: "a@example.fr", name: "A", emailVerified: true };

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "key");
  vi.stubEnv("EMAIL_FROM", "Backtest Lab <bonjour@example.fr>");
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  db.rows.clear();
  db.deleted.length = 0;
});

describe("the date of a deletion", () => {
  it("is 30 days away without a subscription", () => {
    expect(deletionDate(NOW, null).getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it("is the end of a subscription that ends within 30 days (a monthly one)", () => {
    const end = new Date(NOW.getTime() + 12 * DAY);
    expect(deletionDate(NOW, end)).toEqual(end);
  });

  it("is 30 days away at most, even when the subscription runs for months (a yearly one)", () => {
    expect(deletionDate(NOW, new Date(NOW.getTime() + 300 * DAY)).getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it("ignores a period end already past", () => {
    expect(deletionDate(NOW, new Date(NOW.getTime() - DAY)).getTime()).toBe(NOW.getTime() + 30 * DAY);
  });
});

describe("asking for a deletion", () => {
  it("keeps the account, records the date, stops the subscription by then and sends a receipt", async () => {
    const end = new Date(NOW.getTime() + 12 * DAY);
    stripe.subscriptionOf.mockResolvedValueOnce({ periodEnd: end.toISOString() });
    stripe.endSubscriptionBy.mockResolvedValueOnce({ id: "sub_1", how: "period_end", wasEnding: false });
    const at = await scheduleDeletion(user, "fr", NOW);
    expect(at).toEqual(end);
    expect(stripe.endSubscriptionBy).toHaveBeenCalledWith("u1", end);
    expect(await deletionOf("u1")).toEqual(end);
    // Nothing deleted yet.
    expect(db.transaction).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0][0] as { to: string; subject: string; text: string };
    expect(mail.to).toBe("a@example.fr");
    expect(mail.subject).toBe("Suppression de ton compte prévue le 17 décembre 2026");
    expect(mail.text).toContain("Ton abonnement s'arrête au plus tard à cette date");
  });

  it("keeps the first date when asked again", async () => {
    const first = await scheduleDeletion(user, "fr", NOW);
    const again = await scheduleDeletion(user, "fr", new Date(NOW.getTime() + 5 * DAY));
    expect(again).toEqual(first);
    expect(stripe.endSubscriptionBy).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("records nothing when Stripe refuses to stop the subscription", async () => {
    stripe.subscriptionOf.mockResolvedValueOnce({ periodEnd: new Date(NOW.getTime() + 300 * DAY).toISOString() });
    stripe.endSubscriptionBy.mockRejectedValueOnce(new stripe.StripeError("down"));
    await expect(scheduleDeletion(user, "fr", NOW)).rejects.toThrow("down");
    expect(await deletionOf("u1")).toBeNull();
  });
});

describe("cancelling a deletion", () => {
  it("gives the subscription back as it was, then forgets the deletion", async () => {
    stripe.endSubscriptionBy.mockResolvedValueOnce({ id: "sub_1", how: "at", wasEnding: false });
    await scheduleDeletion(user, "fr", NOW);
    expect(await cancelDeletion("u1")).toBe(true);
    expect(stripe.restoreSubscription).toHaveBeenCalledWith({ id: "sub_1", how: "at", wasEnding: false });
    expect(await deletionOf("u1")).toBeNull();
    expect(await cancelDeletion("u1")).toBe(false);
  });
});

describe("the deletion on its date", () => {
  it("deletes only the accounts due, sign-in rows and subscription first", async () => {
    await scheduleDeletion(user, "fr", NOW);
    await scheduleDeletion({ ...user, id: "u2" }, "fr", new Date(NOW.getTime() + 10 * DAY));
    expect(await deleteDueAccounts(new Date(NOW.getTime() + 29 * DAY))).toBe(0);
    expect(await deleteDueAccounts(new Date(NOW.getTime() + 30 * DAY))).toBe(1);
    expect(stripe.cancelSubscriptionsOf).toHaveBeenCalledWith("u1");
    expect(db.deleted[0]).toEqual([
      `DELETE FROM session WHERE "userId" = $1`,
      `DELETE FROM account WHERE "userId" = $1`,
      `SELECT to_regclass('"twoFactor"') IS NOT NULL AS present`,
      `DELETE FROM "twoFactor" WHERE "userId" = $1`,
      `DELETE FROM "user" WHERE id = $1`,
    ]);
    expect(await deletionOf("u1")).toBeNull();
    expect(await deletionOf("u2")).not.toBeNull();
  });

  it("leaves an account whose subscription can't be stopped for the next round, and warns the admins", async () => {
    await scheduleDeletion(user, "fr", NOW);
    stripe.cancelSubscriptionsOf.mockRejectedValueOnce(new Error("Stripe down"));
    expect(await deleteDueAccounts(new Date(NOW.getTime() + 31 * DAY))).toBe(0);
    expect(alertAdmins).toHaveBeenCalledTimes(1);
    expect(await deletionOf("u1")).not.toBeNull();
  });
});
