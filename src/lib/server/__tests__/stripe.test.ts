import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn(async () => []), queryOne: vi.fn(async () => null), transaction: vi.fn() }));
vi.mock("../admin-alert", () => ({ alertAdmins: vi.fn() }));

const stripeModule = await import("../stripe");
const { amountOf, billingOpenFor, couponId, formEncode, liveMode, lookupKey, planOfPrice, promoRefusal, stripeEnabled, verifySignature } = stripeModule;
const db = await import("../db");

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

describe("VAT", () => {
  it("prints the franchise line at the foot of the invoices", async () => {
    const { SALES } = await import("@/lib/legal");
    expect(SALES.vat).toBe("TVA non applicable, article 293 B du CGI");
    expect(formEncode({ invoice_settings: { footer: SALES.vat } })).toBe("invoice_settings%5Bfooter%5D=TVA%20non%20applicable%2C%20article%20293%20B%20du%20CGI");
  });

  it("names the consumer mediator in the terms of sale", async () => {
    const { SALES } = await import("@/lib/legal");
    expect(SALES.mediator.name).toContain("CM2C");
    expect(SALES.mediator.site).toBe("https://www.cm2c.net");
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
    expect(amountOf({ kind: "pack", pack: "intensif" })).toBe(1899);
    expect(amountOf({ kind: "pack", pack: "bt50" })).toBe(299);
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

describe("promotional code", () => {
  const monthly = { kind: "plan", plan: "trader", billing: "month" } as const;
  const before = Date.parse("2026-12-24T12:00:00+01:00");

  it("works for a first monthly subscription, in any case, until the end date", async () => {
    expect(await promoRefusal("u1", "NOEL", monthly, before)).toBeNull();
    expect(await promoRefusal("u1", " noel ", monthly, before)).toBeNull();
    expect(await promoRefusal("u1", "NOEL", monthly, Date.parse("2027-01-04T23:59:00+01:00"))).toBeNull();
  });

  it("works for a yearly subscription too", async () => {
    expect(await promoRefusal("u1", "NOEL", { ...monthly, billing: "year" }, before)).toBeNull();
  });

  it("refuses another code, after the end date, or a recharge", async () => {
    expect(await promoRefusal("u1", "NOEL25", monthly, before)).toBe("Ce code n'existe pas.");
    expect(await promoRefusal("u1", "NOEL", monthly, Date.parse("2027-01-05T00:00:00+01:00"))).toBe("Ce code n'est plus valable.");
    expect(await promoRefusal("u1", "NOEL", { kind: "pack", pack: "ai20" }, before)).toBe("Ce code ne vaut que pour un abonnement, pas pour une recharge.");
  });

  it("refuses an account that already had a subscription", async () => {
    vi.mocked(db.queryOne).mockResolvedValueOnce({ "?column?": 1 });
    expect(await promoRefusal("u1", "NOEL", monthly, before)).toBe("Ce code est réservé à un premier abonnement.");
  });

  it("names each coupon after its terms", () => {
    expect(couponId("trader", "month")).toBe("bl_noel_m50_1m");
    expect(couponId("trader", "year")).toBe("bl_noel_y60");
    expect(couponId("pro", "year")).toBe("bl_noel_y50");
  });
});

describe("refunds and disputes", () => {
  const { handleEvent } = stripeModule;
  const calls: { method: string; url: string }[] = [];
  /** Stripe's answers by path; the calls made are kept. */
  const stripeAnswers = (answers: Record<string, unknown>) =>
    vi.stubGlobal("fetch", async (url: string, init: { method: string }) => {
      const path = url.replace("https://api.stripe.com/v1", "").split("?")[0];
      calls.push({ method: init.method, url: path });
      return { ok: true, status: 200, json: async () => answers[path] ?? {} };
    });
  const ledger = () => vi.mocked(db.query).mock.calls.filter(([sql]) => String(sql).includes("INSERT INTO credit_ledger"));

  afterEach(() => {
    calls.length = 0;
    vi.unstubAllGlobals();
    vi.mocked(db.query).mockReset().mockResolvedValue([]);
    vi.mocked(db.queryOne).mockReset().mockResolvedValue(null);
  });

  const event = (type: string, object: Record<string, unknown>) => ({ id: "evt_1", type, livemode: true, data: { object } });
  const packPayment = { "/payment_intents/pi_1": { metadata: { user_id: "u1", item: "pack:bt200" } } };

  it("takes back the credits of a recharge refunded in full, at most what is left", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_live_abc";
    stripeAnswers(packPayment);
    vi.mocked(db.queryOne).mockResolvedValue({ n: "150" } as never);
    await handleEvent(event("charge.refunded", { id: "ch_1", refunded: true, payment_intent: "pi_1", customer: "cus_1" }));
    expect(ledger()).toHaveLength(1);
    expect(ledger()[0][1]).toEqual(["u1", "backtest", -150, "stripe-back:pi_1"]);
  });

  it("leaves the credits after a partial refund, and a refunded subscription payment alone", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_live_abc";
    stripeAnswers({ ...packPayment, "/payment_intents/pi_2": { metadata: {} } });
    await handleEvent(event("charge.refunded", { id: "ch_1", refunded: false, payment_intent: "pi_1" }));
    await handleEvent(event("charge.refunded", { id: "ch_2", refunded: true, payment_intent: "pi_2", customer: "cus_1" }));
    expect(ledger()).toHaveLength(0);
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("ends the subscriptions of an account whose subscription payment is disputed", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_live_abc";
    stripeAnswers({ "/charges/ch_3": { id: "ch_3", payment_intent: "pi_3", customer: "cus_1" }, "/payment_intents/pi_3": { metadata: {} } });
    vi.mocked(db.queryOne).mockImplementation((async (sql: string) => (sql.includes("billing_customers") ? { user_id: "u1" } : null)) as never);
    vi.mocked(db.query).mockImplementation((async (sql: string) => (sql.includes("FROM subscriptions") ? [{ stripe_subscription_id: "sub_1" }] : [])) as never);
    await handleEvent(event("charge.dispute.created", { id: "dp_1", charge: "ch_3", reason: "fraudulent" }));
    expect(calls).toContainEqual({ method: "DELETE", url: "/subscriptions/sub_1" });
    expect(ledger()).toHaveLength(0);
  });

  it("takes back the credits of a disputed recharge without touching the subscription", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_live_abc";
    stripeAnswers({ "/charges/ch_1": { id: "ch_1", payment_intent: "pi_1", customer: "cus_1" }, ...packPayment });
    vi.mocked(db.queryOne).mockResolvedValue({ n: "500" } as never);
    await handleEvent(event("charge.dispute.created", { id: "dp_2", charge: "ch_1" }));
    expect(ledger()[0][1]).toEqual(["u1", "backtest", -200, "stripe-back:pi_1"]);
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });
});
