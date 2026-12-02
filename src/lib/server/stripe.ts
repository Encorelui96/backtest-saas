import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PACK_BY_ID, PACK_IDS, PLANS, PROMO, isPromoCode, promoActive, promoPercent, type Billing, type PackId, type PlanId } from "@/lib/plans";
import { query, queryOne } from "./db";
import { isAdmin } from "./quotas";
import type { SessionUser } from "./auth";

/**
 * Online payment through Stripe, spoken to over its REST API (no SDK to install).
 *
 * STRIPE_SECRET_KEY opens it: a test key (sk_test_…) only for the site's administrators, so nobody
 * gets an offer with a test card; a live key (sk_live_…) for everyone. STRIPE_WEBHOOK_SECRET checks
 * that the events sent to /api/billing/webhook come from Stripe. The phone app never shows any of it.
 */

const API = "https://api.stripe.com/v1";

const secretKey = () => process.env.STRIPE_SECRET_KEY?.trim() ?? "";

export const stripeEnabled = () => /^(sk|rk)_(test|live)_/.test(secretKey());

/** Whether the key is a live one: test and live customers, prices and subscriptions are separate objects. */
export const liveMode = () => /^(sk|rk)_live_/.test(secretKey());

/** Whether this account can pay online: everyone with a live key, administrators only with a test key. */
export function billingOpenFor(user: Pick<SessionUser, "id" | "email" | "emailVerified"> | null) {
  if (!user || !stripeEnabled()) return false;
  return liveMode() || isAdmin(user);
}

/** The version of the terms of sale the buyer accepts: change it when the terms change, the proof keeps it. */
export const TERMS_VERSION = "2026-11-30";

export class StripeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

type Params = Record<string, unknown>;

/** Stripe's form encoding: nested objects and arrays become a[b][0][c]=value. Undefined values are left out. */
export function formEncode(params: Params): string {
  const out: string[] = [];
  const add = (key: string, value: unknown) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) value.forEach((v, i) => add(`${key}[${i}]`, v));
    else if (typeof value === "object") for (const [k, v] of Object.entries(value as Params)) add(`${key}[${k}]`, v);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  };
  for (const [k, v] of Object.entries(params)) add(k, v);
  return out.join("&");
}

async function stripe<T>(method: "GET" | "POST" | "DELETE", path: string, params: Params = {}, idempotencyKey?: string): Promise<T> {
  const body = formEncode(params);
  const url = method === "GET" && body ? `${API}${path}?${body}` : `${API}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      ...(method !== "GET" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method !== "GET" && body ? body : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
  if (!res.ok) throw new StripeError(data.error?.message ?? `Stripe ${res.status}`, res.status, data.error?.code);
  return data as T;
}

/* ---------- Webhook signature ---------- */

/**
 * Checks the Stripe-Signature header ("t=…,v1=…") against the raw body: an HMAC-SHA256 of "t.body" with the
 * endpoint's secret, sent less than `toleranceSec` ago (a captured event can't be replayed later).
 */
export function verifySignature(rawBody: string, header: string | null, secret: string, now = Date.now(), toleranceSec = 300): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || signatures.length === 0) return false;
  if (Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex"));
  return signatures.some((s) => {
    const got = Buffer.from(s ?? "");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

/* ---------- What is sold ---------- */

export type Item = { kind: "plan"; plan: Exclude<PlanId, "free">; billing: Billing } | { kind: "pack"; pack: PackId };

const cents = (euros: number) => Math.round(euros * 100);

/** The amount, in cents, of an item at today's prices (lib/plans). */
export function amountOf(item: Item) {
  if (item.kind === "pack") return cents(PACK_BY_ID[item.pack].price);
  const p = PLANS[item.plan];
  return cents(item.billing === "year" ? p.yearly : p.monthly);
}

/**
 * A price's lookup key carries its amount: when lib/plans changes a price, a new Stripe price is made,
 * and the subscriptions already running keep theirs until they are moved.
 */
export function lookupKey(item: Item) {
  return item.kind === "pack" ? `bl_pack_${item.pack}_${amountOf(item)}` : `bl_${item.plan}_${item.billing}_${amountOf(item)}`;
}

export const itemLabel = (item: Item) => (item.kind === "pack" ? `pack:${item.pack}` : `plan:${item.plan}:${item.billing}`);

/** The plan and billing a subscription's price stands for, from the metadata the site gave it. */
export function planOfPrice(price: { metadata?: Record<string, string> | null; lookup_key?: string | null }): { plan: Exclude<PlanId, "free">; billing: Billing } | null {
  const plan = price.metadata?.plan;
  const billing = price.metadata?.billing;
  if ((plan === "trader" || plan === "advanced" || plan === "pro") && (billing === "month" || billing === "year")) return { plan, billing };
  const m = price.lookup_key?.match(/^bl_(trader|advanced|pro)_(month|year)_\d+$/);
  return m ? { plan: m[1] as Exclude<PlanId, "free">, billing: m[2] as Billing } : null;
}

interface Price {
  id: string;
  lookup_key?: string | null;
  metadata?: Record<string, string>;
}

const priceIds = new Map<string, string>();

/** The Stripe price for an item, made on first use (with its product) in whichever mode the key is. */
async function priceFor(item: Item): Promise<string> {
  const key = `${liveMode() ? "live" : "test"}:${lookupKey(item)}`;
  const cached = priceIds.get(key);
  if (cached) return cached;
  const find = async () => (await stripe<{ data: Price[] }>("GET", "/prices", { lookup_keys: [lookupKey(item)], active: true, limit: 1 })).data[0]?.id;
  let id = await find();
  if (!id) {
    const productId = item.kind === "pack" ? `bl_pack_${item.pack}` : `bl_plan_${item.plan}`;
    const name = item.kind === "pack" ? `Backtest Lab · ${PACK_BY_ID[item.pack].label}` : `Backtest Lab · offre ${PLANS[item.plan].label}`;
    try {
      await stripe("POST", "/products", { id: productId, name, metadata: { app: "backtestlab" } });
    } catch (e) {
      if (!(e instanceof StripeError && e.code === "resource_already_exists")) throw e;
    }
    try {
      const created = await stripe<Price>("POST", "/prices", {
        product: productId,
        currency: "eur",
        unit_amount: amountOf(item),
        lookup_key: lookupKey(item),
        // Prices shown on the site are what the customer pays.
        tax_behavior: "inclusive",
        ...(item.kind === "plan" ? { recurring: { interval: item.billing }, metadata: { plan: item.plan, billing: item.billing } } : { metadata: { pack: item.pack } }),
      });
      id = created.id;
    } catch (e) {
      // Made at the same moment by another request: take that one.
      id = await find();
      if (!id) throw e;
    }
  }
  priceIds.set(key, id);
  return id;
}

let allMade: Promise<void> | null = null;

/**
 * Makes every offer's and recharge's price once, in the background: Stripe's subscription page can then
 * offer the move to another plan (its settings list the products, which must exist first).
 */
function makeAllPrices() {
  allMade ??= (async () => {
    for (const plan of ["trader", "advanced", "pro"] as const)
      for (const billing of ["month", "year"] as const) await priceFor({ kind: "plan", plan, billing });
    for (const pack of PACK_IDS) await priceFor({ kind: "pack", pack });
  })().catch((e) => {
    allMade = null;
    console.error("[stripe] prix non créés :", e);
  });
  return allMade;
}

/* ---------- Customers ---------- */

async function customerOf(user: SessionUser): Promise<string> {
  const live = liveMode();
  const row = await queryOne<{ stripe_customer_id: string }>("SELECT stripe_customer_id FROM billing_customers WHERE user_id = $1 AND livemode = $2", [user.id, live]);
  if (row) return row.stripe_customer_id;
  const created = await stripe<{ id: string }>("POST", "/customers", { email: user.email, name: user.name || undefined, metadata: { user_id: user.id } }, `customer-${live ? "live" : "test"}-${user.id}`);
  await query("INSERT INTO billing_customers (user_id, livemode, stripe_customer_id) VALUES ($1, $2, $3) ON CONFLICT (user_id, livemode) DO NOTHING", [user.id, live, created.id]);
  const kept = await queryOne<{ stripe_customer_id: string }>("SELECT stripe_customer_id FROM billing_customers WHERE user_id = $1 AND livemode = $2", [user.id, live]);
  return kept?.stripe_customer_id ?? created.id;
}

/* ---------- Subscriptions ---------- */

export interface SubscriptionState {
  plan: Exclude<PlanId, "free">;
  billing: Billing;
  status: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

/** Statuses during which the offer stays open: paid, or a failed renewal Stripe is still retrying. */
const KEEPS_PLAN = new Set(["active", "trialing", "past_due"]);

/** The account's current subscription in this mode, if one is running. */
export async function subscriptionOf(userId: string): Promise<SubscriptionState | null> {
  const row = await queryOne<{ plan: PlanId; billing: Billing; status: string; current_period_end: Date | null; cancel_at_period_end: boolean }>(
    `SELECT plan, billing, status, current_period_end, cancel_at_period_end FROM subscriptions
     WHERE user_id = $1 AND livemode = $2 AND status = ANY($3) ORDER BY updated_at DESC LIMIT 1`,
    [userId, liveMode(), [...KEEPS_PLAN]],
  );
  if (!row || row.plan === "free") return null;
  return {
    plan: row.plan,
    billing: row.billing,
    status: row.status,
    periodEnd: row.current_period_end ? new Date(row.current_period_end).toISOString() : null,
    cancelAtPeriodEnd: row.cancel_at_period_end,
  };
}

interface StripeSubscription {
  id: string;
  status: string;
  customer: string;
  livemode: boolean;
  metadata?: Record<string, string>;
  cancel_at_period_end?: boolean;
  cancel_at?: number | null;
  current_period_end?: number;
  items: { data: { price: Price; current_period_end?: number }[] };
}

async function userOfCustomer(customer: string): Promise<string | null> {
  const row = await queryOne<{ user_id: string }>("SELECT user_id FROM billing_customers WHERE stripe_customer_id = $1", [customer]);
  return row?.user_id ?? null;
}

/**
 * Reads a subscription from Stripe (never from the event, which can arrive out of order) and makes
 * the account's offer follow it. Only an offer the subscription gave is taken back when it ends:
 * an offer given by hand stays.
 */
export async function syncSubscription(subscriptionId: string) {
  const sub = await stripe<StripeSubscription>("GET", `/subscriptions/${subscriptionId}`);
  const userId = sub.metadata?.user_id || (await userOfCustomer(sub.customer));
  if (!userId) {
    console.warn(`[stripe] abonnement ${sub.id} sans compte connu`);
    return;
  }
  const exists = await queryOne<{ id: string }>(`SELECT id FROM "user" WHERE id = $1`, [userId]);
  if (!exists) return;
  const item = sub.items.data[0];
  const what = item ? planOfPrice(item.price) : null;
  if (!what) {
    console.warn(`[stripe] abonnement ${sub.id} : prix inconnu`);
    return;
  }
  const periodEnd = sub.current_period_end ?? item.current_period_end;
  await query(
    `INSERT INTO subscriptions (stripe_subscription_id, user_id, livemode, plan, billing, status, current_period_end, cancel_at_period_end, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
     ON CONFLICT (stripe_subscription_id) DO UPDATE SET plan = EXCLUDED.plan, billing = EXCLUDED.billing, status = EXCLUDED.status,
       current_period_end = EXCLUDED.current_period_end, cancel_at_period_end = EXCLUDED.cancel_at_period_end, updated_at = now()`,
    [sub.id, userId, sub.livemode, what.plan, what.billing, sub.status, periodEnd ? new Date(periodEnd * 1000) : null, Boolean(sub.cancel_at_period_end || sub.cancel_at)],
  );
  await applyPlan(userId, sub.livemode);
}

/** Sets the account's offer from its running subscriptions in that mode (the best one), or back to free. */
async function applyPlan(userId: string, live: boolean) {
  const running = await query<{ plan: PlanId }>("SELECT plan FROM subscriptions WHERE user_id = $1 AND livemode = $2 AND status = ANY($3)", [userId, live, [...KEEPS_PLAN]]);
  const order: PlanId[] = ["free", "trader", "advanced", "pro"];
  const best = running.reduce<PlanId>((b, r) => (order.indexOf(r.plan) > order.indexOf(b) ? r.plan : b), "free");
  if (best !== "free") {
    await query(
      `INSERT INTO plans (user_id, plan, source, updated_at) VALUES ($1, $2, 'stripe', now())
       ON CONFLICT (user_id) DO UPDATE SET plan = EXCLUDED.plan, source = 'stripe', updated_at = now()`,
      [userId, best],
    );
  } else {
    await query(`UPDATE plans SET plan = 'free', updated_at = now() WHERE user_id = $1 AND source = 'stripe'`, [userId]);
  }
}

/** Ends the account's running subscriptions now, before the account is deleted: nobody is charged for a deleted account. */
export async function cancelSubscriptionsOf(userId: string) {
  if (!stripeEnabled()) return;
  const rows = await query<{ stripe_subscription_id: string }>(
    "SELECT stripe_subscription_id FROM subscriptions WHERE user_id = $1 AND livemode = $2 AND status <> ALL($3)",
    [userId, liveMode(), ["canceled", "incomplete_expired"]],
  );
  for (const r of rows) {
    try {
      await stripe("DELETE", `/subscriptions/${r.stripe_subscription_id}`);
    } catch (e) {
      // Already ended at Stripe: nothing left to stop.
      if (!(e instanceof StripeError && e.code === "resource_missing")) throw e;
    }
  }
}

/* ---------- Checkout and portal ---------- */

export function siteUrl() {
  return (process.env.SITE_URL || process.env.BETTER_AUTH_URL || "https://backtestlab.fr").replace(/\/$/, "");
}

/* ---------- Promotional code ---------- */

/** How many invoices the coupon lowers: the first month(s) of a monthly subscription, the first year of a yearly one. */
const promoInvoices = (billing: Billing) => (billing === "year" ? 1 : PROMO.month.months);

/** Stripe's coupon for the code on an offer and billing: its id carries its terms, so new terms make a new coupon. */
export function couponId(plan: Exclude<PlanId, "free">, billing: Billing) {
  const pct = promoPercent(plan, billing);
  return billing === "year" ? `bl_${PROMO.code.toLowerCase()}_y${pct}` : `bl_${PROMO.code.toLowerCase()}_m${pct}_${promoInvoices(billing)}m`;
}

/** Whether the account ever had a subscription in this mode, whatever became of it: the code is for a first one. */
async function everSubscribed(userId: string) {
  return Boolean(await queryOne("SELECT 1 FROM subscriptions WHERE user_id = $1 AND livemode = $2 LIMIT 1", [userId, liveMode()]));
}

/**
 * Why `code` can't be used for `item` by this account, or null when it can. Checked by the server:
 * the page only shows the lowered price.
 */
export async function promoRefusal(userId: string, code: string, item: Item, now = Date.now()): Promise<string | null> {
  if (!isPromoCode(code)) return "Ce code n'existe pas.";
  if (!promoActive(now)) return "Ce code n'est plus valable.";
  if (item.kind !== "plan") return "Ce code ne vaut que pour un abonnement, pas pour une recharge.";
  if (await everSubscribed(userId)) return "Ce code est réservé à un premier abonnement.";
  return null;
}

/** The coupon for an offer and billing, made on first use in whichever mode the key is, usable until the end date. */
async function ensureCoupon(plan: Exclude<PlanId, "free">, billing: Billing): Promise<string> {
  const id = couponId(plan, billing);
  try {
    await stripe("GET", `/coupons/${id}`);
    return id;
  } catch (e) {
    if (!(e instanceof StripeError && e.status === 404)) throw e;
  }
  const pct = promoPercent(plan, billing);
  const invoices = promoInvoices(billing);
  try {
    await stripe("POST", "/coupons", {
      id,
      name: billing === "year" ? `${PROMO.code} −${pct} % la première année` : `${PROMO.code} −${pct} % ${invoices > 1 ? `les ${invoices} premiers mois` : "le premier mois"}`,
      percent_off: pct,
      // "once": the first invoice only, a month or a whole year; "repeating": several monthly invoices.
      ...(invoices > 1 ? { duration: "repeating", duration_in_months: invoices } : { duration: "once" }),
      redeem_by: Math.floor(Date.parse(PROMO.endsAt) / 1000),
      metadata: { app: "backtestlab", code: PROMO.code },
    });
  } catch (e) {
    // Two buyers at the same moment: the other request made it.
    if (!(e instanceof StripeError && e.code === "resource_already_exists")) throw e;
  }
  return id;
}

/** A Stripe Checkout page for a subscription or a recharge; its address, to send the browser to. */
export async function createCheckout(user: SessionUser, item: Item, lang: "fr" | "en", promo = false): Promise<string> {
  const customer = await customerOf(user);
  const price = await priceFor(item);
  void makeAllPrices();
  const prefix = lang === "en" ? "/en" : "";
  const base = siteUrl();
  const discount = promo && item.kind === "plan" ? await ensureCoupon(item.plan, item.billing) : null;
  const metadata = { user_id: user.id, item: itemLabel(item), terms: TERMS_VERSION, ...(discount ? { promo: PROMO.code } : {}) };
  const session = await stripe<{ id: string; url: string }>("POST", "/checkout/sessions", {
    mode: item.kind === "plan" ? "subscription" : "payment",
    customer,
    client_reference_id: user.id,
    line_items: [{ price, quantity: 1 }],
    ...(discount ? { discounts: [{ coupon: discount }] } : {}),
    locale: lang,
    metadata,
    ...(item.kind === "plan" ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
    success_url: `${base}${prefix}/compte?paiement=ok`,
    cancel_url: `${base}${prefix}/tarifs`,
  });
  await query("INSERT INTO billing_consents (user_id, item, checkout_session_id, terms_version) VALUES ($1, $2, $3, $4)", [user.id, itemLabel(item), session.id, TERMS_VERSION]);
  return session.url;
}

/** Stripe's page to change offer, update the card, see the invoices or cancel; null without a customer yet. */
export async function createPortal(user: SessionUser, lang: "fr" | "en"): Promise<string | null> {
  const row = await queryOne<{ stripe_customer_id: string }>("SELECT stripe_customer_id FROM billing_customers WHERE user_id = $1 AND livemode = $2", [user.id, liveMode()]);
  if (!row) return null;
  const session = await stripe<{ url: string }>("POST", "/billing_portal/sessions", {
    customer: row.stripe_customer_id,
    locale: lang,
    return_url: `${siteUrl()}${lang === "en" ? "/en" : ""}/compte`,
  });
  return session.url;
}

/* ---------- Events ---------- */

interface CheckoutSession {
  id: string;
  mode: "payment" | "subscription" | "setup";
  payment_status: string;
  subscription?: string | null;
  client_reference_id?: string | null;
  metadata?: Record<string, string>;
}

/** Credits a paid recharge once (reason stripe:<session id>, unique per credit kind). */
async function creditPack(session: CheckoutSession) {
  const userId = session.metadata?.user_id || session.client_reference_id;
  const id = session.metadata?.item?.match(/^pack:(\w+)$/)?.[1];
  // Any pack ever sold, the ones no longer on sale included: a payment begun before a change is still credited.
  const pack = id && id in PACK_BY_ID ? (id as PackId) : undefined;
  if (!userId || !pack) return;
  const exists = await queryOne<{ id: string }>(`SELECT id FROM "user" WHERE id = $1`, [userId]);
  if (!exists) return;
  for (const [kind, n] of Object.entries(PACK_BY_ID[pack].credits)) {
    if (n && n > 0)
      await query("INSERT INTO credit_ledger (user_id, kind, delta, reason) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [userId, kind, n, `stripe:${session.id}`]);
  }
}

export interface StripeEvent {
  id: string;
  type: string;
  livemode: boolean;
  data: { object: Record<string, unknown> };
}

/** Acts on one event. Each step can run twice without effect: Stripe sends an event again when it isn't answered in time. */
export async function handleEvent(event: StripeEvent) {
  // An event from the other mode concerns objects this key can't read.
  if (event.livemode !== liveMode()) return;
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = obj as unknown as CheckoutSession;
      if (session.mode === "payment" && session.payment_status === "paid") await creditPack(session);
      if (session.mode === "subscription" && session.subscription) await syncSubscription(session.subscription);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      await syncSubscription(String(obj.id));
      break;
  }
}
