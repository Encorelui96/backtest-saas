import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn(async () => []), queryOne: vi.fn(async () => null), transaction: vi.fn() }));

const { amountOf, billingOpenFor, formEncode, liveMode, lookupKey, planOfPrice, stripeEnabled, verifySignature } = await import("../stripe");

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

describe("formEncode", () => {
  it("writes nested objects and arrays the way Stripe reads them", () => {
    const body = formEncode({ mode: "subscription", line_items: [{ price: "price_1", quantity: 1 }], metadata: { user_id: "u 1" }, skip: undefined });
    expect(body).toBe("mode=subscription&line_items%5B0%5D%5Bprice%5D=price_1&line_items%5B0%5D%5Bquantity%5D=1&metadata%5Buser_id%5D=u%201");
  });
});

describe("verifySignature", () => {
  const secret = "whsec_test";
  const body = '{"id":"evt_1"}';
  const sign = (t: number, payload = body) => createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");

  it("accepts Stripe's signature of the raw body", () => {
    const t = 1_800_000_000;
    expect(verifySignature(body, `t=${t},v1=${sign(t)}`, secret, t * 1000)).toBe(true);
  });

  it("accepts a header with several signatures when one matches", () => {
    const t = 1_800_000_000;
    expect(verifySignature(body, `t=${t},v1=deadbeef,v1=${sign(t)}`, secret, t * 1000)).toBe(true);
  });

  it("refuses a changed body, another secret, an old event and a missing header", () => {
    const t = 1_800_000_000;
    expect(verifySignature('{"id":"evt_2"}', `t=${t},v1=${sign(t)}`, secret, t * 1000)).toBe(false);
    expect(verifySignature(body, `t=${t},v1=${sign(t)}`, "whsec_other", t * 1000)).toBe(false);
    expect(verifySignature(body, `t=${t},v1=${sign(t)}`, secret, (t + 600) * 1000)).toBe(false);
    expect(verifySignature(body, null, secret)).toBe(false);
  });
});

describe("prices", () => {
  it("charges what the pricing page shows, in cents", () => {
    expect(amountOf({ kind: "plan", plan: "trader", billing: "month" })).toBe(1490);
    expect(amountOf({ kind: "plan", plan: "trader", billing: "year" })).toBe(14900);
    expect(amountOf({ kind: "plan", plan: "pro", billing: "month" })).toBe(4900);
    expect(amountOf({ kind: "pack", pack: "combo" })).toBe(1200);
  });

  it("puts the amount in the lookup key, so a new price makes a new Stripe price", () => {
    expect(lookupKey({ kind: "plan", plan: "advanced", billing: "year" })).toBe("bl_advanced_year_29000");
    expect(lookupKey({ kind: "pack", pack: "ai50" })).toBe("bl_pack_ai50_900");
  });

  it("reads the plan back from a price's metadata, or from its lookup key", () => {
    expect(planOfPrice({ metadata: { plan: "pro", billing: "year" } })).toEqual({ plan: "pro", billing: "year" });
    expect(planOfPrice({ metadata: {}, lookup_key: "bl_trader_month_1490" })).toEqual({ plan: "trader", billing: "month" });
    expect(planOfPrice({ metadata: {}, lookup_key: "bl_pack_ai50_900" })).toBeNull();
    expect(planOfPrice({ metadata: { plan: "free", billing: "month" } })).toBeNull();
  });
});

describe("who can pay", () => {
  const admin = { id: "admin1", email: "a@x.fr", emailVerified: true };
  const someone = { id: "u2", email: "b@x.fr", emailVerified: true };

  it("is closed without a key", () => {
    delete process.env.STRIPE_SECRET_KEY;
    expect(stripeEnabled()).toBe(false);
    expect(billingOpenFor(admin)).toBe(false);
  });

  it("opens a test key to administrators only, so nobody gets an offer with a test card", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_abc";
    process.env.ADMIN_USER_IDS = "admin1";
    expect(liveMode()).toBe(false);
    expect(billingOpenFor(admin)).toBe(true);
    expect(billingOpenFor(someone)).toBe(false);
    expect(billingOpenFor(null)).toBe(false);
  });

  it("opens a live key to every signed-in account", () => {
    process.env.STRIPE_SECRET_KEY = "sk_live_abc";
    expect(liveMode()).toBe(true);
    expect(billingOpenFor(someone)).toBe(true);
  });
});
