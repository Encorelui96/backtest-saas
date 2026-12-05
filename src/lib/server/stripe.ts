import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PACK_BY_ID, PACK_IDS, PLANS, PROMO, isPromoCode, promoActive, promoPercent, type Billing, type PackId, type PlanId } from "@/lib/plans";
import { Resend } from "resend";
import { RETENTION, changeWhen, retentionCouponId, retentionOpen, type LeaveReason, type PaidPlan } from "@/lib/billing-rules";
import { cancellationEmail } from "@/lib/billing-email";
import { SALES } from "@/lib/legal";
import type { Lang } from "@/lib/i18n";
import { query, queryOne } from "./db";
import { UserError } from "./errors";
import { isAdmin } from "./quotas";
import { alertAdmins } from "./admin-alert";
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
export const TERMS_VERSION = "2026-12-05";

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
  // The VAT line at the foot of every invoice of this customer (franchise en base: no VAT, the mention is required).
  const created = await stripe<{ id: string }>(
    "POST",
    "/customers",
    { email: user.email, name: user.name || undefined, metadata: { user_id: user.id }, invoice_settings: { footer: SALES.vat } },
    `customer-${live ? "live" : "test"}-${user.id}`,
  );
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

const cardConfigs = new Map<string, Promise<string>>();

/**
 * Stripe's page reduced to the card and the invoices: the offer is changed and the subscription cancelled on the
 * site's own page (/compte/abonnement). Made once per mode, found again by its metadata.
 */
function cardPortalConfiguration(): Promise<string> {
  const mode = liveMode() ? "live" : "test";
  let made = cardConfigs.get(mode);
  if (!made) {
    made = (async () => {
      const list = await stripe<{ data: { id: string; metadata?: Record<string, string> | null }[] }>("GET", "/billing_portal/configurations", { active: true, limit: 100 });
      const found = list.data.find((c) => c.metadata?.purpose === "card-invoices");
      if (found) return found.id;
      const created = await stripe<{ id: string }>("POST", "/billing_portal/configurations", {
        business_profile: { headline: "Backtest Lab · ta carte bancaire et tes factures" },
        features: {
          payment_method_update: { enabled: true },
          invoice_history: { enabled: true },
          customer_update: { enabled: false },
          subscription_cancel: { enabled: false },
          subscription_update: { enabled: false },
        },
        metadata: { app: "backtestlab", purpose: "card-invoices" },
      });
      return created.id;
    })();
    made.catch(() => cardConfigs.delete(mode));
    cardConfigs.set(mode, made);
  }
  return made;
}

/** Stripe's page for the card and the invoices only; null without a customer yet. */
export async function createPortal(user: SessionUser, lang: "fr" | "en"): Promise<string | null> {
  const row = await queryOne<{ stripe_customer_id: string }>("SELECT stripe_customer_id FROM billing_customers WHERE user_id = $1 AND livemode = $2", [user.id, liveMode()]);
  if (!row) return null;
  const session = await stripe<{ url: string }>("POST", "/billing_portal/sessions", {
    customer: row.stripe_customer_id,
    configuration: await cardPortalConfiguration(),
    locale: lang,
    return_url: `${siteUrl()}${lang === "en" ? "/en" : ""}/compte/abonnement`,
  });
  return session.url;
}

/* ---------- The subscription page (/compte/abonnement) ---------- */

type Ref = string | { id: string } | null | undefined;
const idOf = (x: Ref) => (typeof x === "string" ? x : x?.id) ?? undefined;
const iso = (unix: number) => new Date(unix * 1000).toISOString();

interface PhaseDiscount {
  coupon?: Ref;
  discount?: Ref;
  promotion_code?: Ref;
}

interface Schedule {
  id: string;
  metadata?: Record<string, string> | null;
  phases: { start_date: number; end_date: number; items: { price: string | Price; quantity?: number }[]; discounts?: PhaseDiscount[] | null }[];
}

interface FullSubscription extends StripeSubscription {
  schedule?: string | Schedule | null;
  items: { data: { id: string; price: Price; quantity?: number; current_period_end?: number }[] };
}

/** The account's running subscription, read from Stripe with its schedule (a change of offer waiting for the end of the period). */
async function runningSubscription(userId: string): Promise<FullSubscription | null> {
  const row = await queryOne<{ stripe_subscription_id: string }>(
    `SELECT stripe_subscription_id FROM subscriptions WHERE user_id = $1 AND livemode = $2 AND status = ANY($3) ORDER BY updated_at DESC LIMIT 1`,
    [userId, liveMode(), [...KEEPS_PLAN]],
  );
  if (!row) return null;
  return stripe<FullSubscription>("GET", `/subscriptions/${row.stripe_subscription_id}`, { expand: ["schedule"] });
}

const periodEndOf = (sub: FullSubscription) => sub.current_period_end ?? sub.items.data[0]?.current_period_end;
const endingOf = (sub: FullSubscription) => Boolean(sub.cancel_at_period_end || sub.cancel_at);

/** The change of offer the schedule holds for the end of the period, from the metadata the site gave it. */
function pendingOf(sub: FullSubscription): { plan: PaidPlan; billing: Billing; at: string } | null {
  const schedule = typeof sub.schedule === "object" ? sub.schedule : null;
  const plan = schedule?.metadata?.next_plan;
  const billing = schedule?.metadata?.next_billing;
  const at = schedule?.phases[0]?.end_date;
  if (!at || (plan !== "trader" && plan !== "advanced" && plan !== "pro") || (billing !== "month" && billing !== "year")) return null;
  return { plan, billing, at: iso(at) };
}

const retentionTaken = (userId: string) =>
  queryOne<{ accepted_at: Date }>("SELECT accepted_at FROM retention_offers WHERE user_id = $1 AND livemode = $2", [userId, liveMode()]);

export interface SubscriptionPage {
  plan: PaidPlan;
  billing: Billing;
  status: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pending: { plan: PaidPlan; billing: Billing; at: string } | null;
  /** The cancellation bonus: whether it can still be offered, and whether it is lowering the invoices now. */
  bonus: { open: boolean; active: boolean };
  /** What identifies the contract on the cancellation page: its reference and the account's address. */
  reference: string;
  email: string;
  test: boolean;
}

/** What the subscription page shows; null without a running subscription. */
export async function subscriptionPage(user: SessionUser): Promise<SubscriptionPage | null> {
  const sub = await runningSubscription(user.id);
  const item = sub?.items.data[0];
  const what = item ? planOfPrice(item.price) : null;
  if (!sub || !what) return null;
  const end = periodEndOf(sub);
  const pending = pendingOf(sub);
  const taken = await retentionTaken(user.id);
  const cancelAtPeriodEnd = endingOf(sub);
  return {
    ...what,
    status: sub.status,
    periodEnd: end ? iso(end) : null,
    cancelAtPeriodEnd,
    pending,
    bonus: {
      open: retentionOpen({ billing: what.billing, status: sub.status, cancelAtPeriodEnd, pending: Boolean(pending), used: Boolean(taken) }),
      active: Boolean(taken && Date.now() - new Date(taken.accepted_at).getTime() < RETENTION.months * 31 * 86_400_000),
    },
    reference: sub.id,
    email: user.email,
    test: !liveMode(),
  };
}

async function releaseSchedule(sub: FullSubscription) {
  const id = idOf(sub.schedule);
  if (!id) return;
  try {
    await stripe("POST", `/subscription_schedules/${id}/release`);
  } catch (e) {
    // Already released or ended: nothing left waiting.
    if (!(e instanceof StripeError && (e.code === "resource_missing" || e.status === 400))) throw e;
  }
}

/** The existing discounts of a phase, sent back as they are: a schedule update unsets what it isn't given. */
function keptDiscount(d: PhaseDiscount) {
  const discount = idOf(d.discount);
  if (discount) return { discount };
  const coupon = idOf(d.coupon);
  if (coupon) return { coupon };
  const promotion_code = idOf(d.promotion_code);
  return promotion_code ? { promotion_code } : null;
}

async function requireRunning(userId: string) {
  const sub = await runningSubscription(userId);
  const item = sub?.items.data[0];
  const what = item ? planOfPrice(item.price) : null;
  if (!sub || !item || !what) throw new UserError("Aucun abonnement en cours sur ce compte.");
  return { sub, item, what };
}

export type ChangeResult = { done: "now" } | { done: "end"; at: string } | { payment: string | null };

/**
 * Moves the subscription to another offer: a dearer one (or the same by the year) at once, the days left paid pro rata
 * with the saved card; a cheaper one (or the same by the month) at the end of the period already paid, through a
 * schedule. A payment that needs the bank's approval leaves the offer unchanged and answers the invoice to pay.
 */
export async function changeOffer(user: SessionUser, to: { plan: PaidPlan; billing: Billing }): Promise<ChangeResult> {
  const { sub, item, what } = await requireRunning(user.id);
  if (endingOf(sub)) throw new UserError("Ton abonnement se termine : reprends-le d'abord pour changer d'offre.");
  if (sub.status !== "active" && sub.status !== "trialing") throw new UserError("Le dernier paiement n'est pas passé : mets ta carte à jour avant de changer d'offre.");
  const when = changeWhen(what, to);
  if (!when) throw new UserError("C'est déjà ton offre.");
  const price = await priceFor({ kind: "plan", ...to });
  // A change already waiting is replaced by this one.
  await releaseSchedule(sub);
  if (when === "now") {
    const updated = await stripe<FullSubscription & { pending_update?: unknown; latest_invoice?: string | { hosted_invoice_url?: string | null } | null }>(
      "POST",
      `/subscriptions/${sub.id}`,
      { items: [{ id: item.id, price, quantity: 1 }], proration_behavior: "always_invoice", payment_behavior: "pending_if_incomplete", expand: ["latest_invoice"] },
    );
    if (updated.pending_update) {
      const invoice = updated.latest_invoice;
      return { payment: typeof invoice === "object" && invoice ? (invoice.hosted_invoice_url ?? null) : null };
    }
    await syncSubscription(sub.id);
    return { done: "now" };
  }
  const schedule = await stripe<Schedule>("POST", "/subscription_schedules", { from_subscription: sub.id });
  const first = schedule.phases[0];
  try {
    await stripe("POST", `/subscription_schedules/${schedule.id}`, {
      end_behavior: "release",
      metadata: { app: "backtestlab", next_plan: to.plan, next_billing: to.billing },
      phases: [
        {
          items: first.items.map((i) => ({ price: typeof i.price === "string" ? i.price : i.price.id, quantity: i.quantity ?? 1 })),
          start_date: first.start_date,
          end_date: first.end_date,
          discounts: (first.discounts ?? []).map(keptDiscount).filter((d) => d !== null),
        },
        { items: [{ price, quantity: 1 }], duration: { interval: to.billing, interval_count: 1 } },
      ],
    });
  } catch (e) {
    await stripe("POST", `/subscription_schedules/${schedule.id}/release`).catch(() => undefined);
    throw e;
  }
  return { done: "end", at: iso(first.end_date) };
}

/** Drops the change of offer waiting for the end of the period: the subscription keeps its offer. */
export async function dropPendingChange(user: SessionUser) {
  const sub = await runningSubscription(user.id);
  if (sub) await releaseSchedule(sub);
}

async function sendCancellationEmail(to: string, o: Parameters<typeof cancellationEmail>[0]) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  try {
    const { error } = await new Resend(key).emails.send({ from, to, ...cancellationEmail(o) });
    if (error) throw new Error(error.message);
  } catch (e) {
    // The cancellation stands either way; the page has already said when the offer ends.
    console.error("[stripe] e-mail de résiliation non envoyé", e);
  }
}

/**
 * Cancels at the end of the period already paid, as the terms of sale say, keeps the notice and its optional reasons,
 * and confirms it by e-mail with the end date (Code de la consommation, art. L. 215-1-1).
 */
export async function cancelSubscription(user: SessionUser, why: { reasons: LeaveReason[]; comment?: string }, lang: Lang): Promise<{ endsAt: string | null }> {
  const { sub, what } = await requireRunning(user.id);
  const end = periodEndOf(sub);
  const endsAt = end ? iso(end) : null;
  if (endingOf(sub)) return { endsAt };
  await releaseSchedule(sub);
  await stripe("POST", `/subscriptions/${sub.id}`, { cancel_at_period_end: true });
  await query(
    "INSERT INTO cancellations (user_id, livemode, stripe_subscription_id, plan, billing, ends_at, reasons, comment) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    [user.id, liveMode(), sub.id, what.plan, what.billing, endsAt, why.reasons, why.comment?.trim() || null],
  );
  await syncSubscription(sub.id);
  await sendCancellationEmail(user.email, { lang, site: siteUrl(), plan: what.plan, billing: what.billing, endsAt, reference: sub.id });
  return { endsAt };
}

/** Takes back a cancellation before its date: the subscription renews again. */
export async function resumeSubscription(user: SessionUser) {
  const { sub } = await requireRunning(user.id);
  if (!endingOf(sub)) return;
  await stripe("POST", `/subscriptions/${sub.id}`, { cancel_at_period_end: false });
  await syncSubscription(sub.id);
}

/** How a deletion of the account set the end of its subscription, so cancelling the deletion can take it back. */
export interface SubscriptionEnd {
  id: string;
  /** "period_end": it stops renewing; "at": it stops on the deletion date, before its period's end (a yearly one). */
  how: "period_end" | "at";
  /** It was already set to end at its period's end before the deletion was asked. */
  wasEnding: boolean;
}

/**
 * A deletion asked from Mon compte (account-deletion.ts): the running subscription ends by `at`, never renewed. At the
 * end of its period if that comes first (a monthly one); else on `at` itself, with no refund of the days left (a
 * yearly one: the account goes 30 days after the request at most, Gabin's choice of 2026-12-05). Null when there is
 * no running subscription, or it already ends by `at`.
 */
export async function endSubscriptionBy(userId: string, at: Date): Promise<SubscriptionEnd | null> {
  if (!stripeEnabled()) return null;
  const sub = await runningSubscription(userId);
  if (!sub) return null;
  const end = periodEndOf(sub);
  const endsBy = end !== undefined && end * 1000 <= at.getTime();
  const wasEnding = endingOf(sub);
  if (wasEnding && endsBy) return null;
  await releaseSchedule(sub);
  if (endsBy) await stripe("POST", `/subscriptions/${sub.id}`, { cancel_at_period_end: true });
  else await stripe("POST", `/subscriptions/${sub.id}`, { cancel_at: Math.floor(at.getTime() / 1000), proration_behavior: "none" });
  await syncSubscription(sub.id);
  return { id: sub.id, how: endsBy ? "period_end" : "at", wasEnding };
}

/** The deletion was cancelled: the subscription goes back to how it was before (renewing, or ending at its period's end). */
export async function restoreSubscription(end: SubscriptionEnd) {
  if (!stripeEnabled()) return;
  try {
    if (end.wasEnding) await stripe("POST", `/subscriptions/${end.id}`, { cancel_at_period_end: true });
    else if (end.how === "period_end") await stripe("POST", `/subscriptions/${end.id}`, { cancel_at_period_end: false });
    else await stripe("POST", `/subscriptions/${end.id}`, { cancel_at: "" });
  } catch (e) {
    // Already ended at Stripe: nothing left to restore.
    if (!(e instanceof StripeError && (e.code === "resource_missing" || e.status === 400))) throw e;
    return;
  }
  await syncSubscription(end.id);
}

/** The bonus's coupon, made on first use in whichever mode the key is. */
async function ensureRetentionCoupon(): Promise<string> {
  const id = retentionCouponId();
  try {
    await stripe("GET", `/coupons/${id}`);
    return id;
  } catch (e) {
    if (!(e instanceof StripeError && e.status === 404)) throw e;
  }
  try {
    await stripe("POST", "/coupons", {
      id,
      name: `Bonus −${RETENTION.percentOff} % pendant ${RETENTION.months} mois`,
      percent_off: RETENTION.percentOff,
      duration: "repeating",
      duration_in_months: RETENTION.months,
      metadata: { app: "backtestlab", kind: "retention" },
    });
  } catch (e) {
    if (!(e instanceof StripeError && e.code === "resource_already_exists")) throw e;
  }
  return id;
}

/** Applies the cancellation bonus to the subscription, once per account: claimed first, released if Stripe refuses. */
export async function acceptRetention(user: SessionUser): Promise<{ ok: true }> {
  const { sub, what } = await requireRunning(user.id);
  const open = retentionOpen({ billing: what.billing, status: sub.status, cancelAtPeriodEnd: endingOf(sub), pending: Boolean(pendingOf(sub)), used: false });
  if (!open) throw new UserError("Ce bonus n'est pas disponible pour cet abonnement.");
  const claimed = await queryOne<{ user_id: string }>(
    "INSERT INTO retention_offers (user_id, livemode, stripe_subscription_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id",
    [user.id, liveMode(), sub.id],
  );
  if (!claimed) throw new UserError("Tu as déjà profité de ce bonus.");
  try {
    await stripe("POST", `/subscriptions/${sub.id}`, { discounts: [{ coupon: await ensureRetentionCoupon() }] });
  } catch (e) {
    await query("DELETE FROM retention_offers WHERE user_id = $1 AND livemode = $2", [user.id, liveMode()]).catch(() => undefined);
    throw e;
  }
  return { ok: true };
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

/* ---------- Refunds and disputes ---------- */

interface Charge {
  id: string;
  amount?: number;
  refunded?: boolean;
  customer?: Ref;
  payment_intent?: Ref;
}

interface Dispute {
  id: string;
  charge: Ref;
  amount?: number;
  reason?: string;
}

/** Whose payment it was and what it bought, read from Stripe: the site wrote both on a recharge's payment. */
async function paymentOf(charge: Charge): Promise<{ userId: string | null; pack: PackId | null; ref: string }> {
  const intent = idOf(charge.payment_intent);
  const metadata = intent ? (await stripe<{ metadata?: Record<string, string> }>("GET", `/payment_intents/${intent}`)).metadata : undefined;
  const customer = idOf(charge.customer);
  const userId = metadata?.user_id || (customer ? await userOfCustomer(customer) : null);
  const id = metadata?.item?.match(/^pack:(\w+)$/)?.[1];
  return { userId, pack: id && id in PACK_BY_ID ? (id as PackId) : null, ref: intent ?? charge.id };
}

/**
 * Takes back what a recharge credited, once per payment (reason stripe-back:<payment>): at most what is left,
 * so credits already spent never leave a debt that a later recharge would pay.
 */
async function takeBackPack(userId: string, pack: PackId, ref: string) {
  for (const [kind, n] of Object.entries(PACK_BY_ID[pack].credits)) {
    if (!n || n <= 0) continue;
    const left = await queryOne<{ n: string }>("SELECT coalesce(sum(delta), 0) AS n FROM credit_ledger WHERE user_id = $1 AND kind = $2", [userId, kind]);
    const take = Math.min(n, Math.max(0, Number(left?.n ?? 0)));
    if (take > 0) await query("INSERT INTO credit_ledger (user_id, kind, delta, reason) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [userId, kind, -take, `stripe-back:${ref}`]);
  }
}

/**
 * A recharge refunded in full loses the credits it gave. A refunded subscription payment changes nothing here:
 * the offer follows the subscription, which is ended in Stripe when it must end.
 */
async function onRefund(charge: Charge) {
  if (!charge.refunded) return;
  const { userId, pack, ref } = await paymentOf(charge);
  if (!userId || !pack) return;
  await takeBackPack(userId, pack, ref);
  console.log(`[stripe] recharge ${pack} remboursée : crédits repris au compte ${userId}`);
}

/**
 * A payment contested with the bank: the money is taken back from the seller, with a fee. A recharge loses
 * its credits; a subscription payment ends the account's subscriptions at once, so nothing more is charged
 * to a card whose holder contests it. The administrators get an e-mail: the answer to the bank is given in Stripe.
 */
async function onDispute(dispute: Dispute) {
  const chargeId = idOf(dispute.charge);
  if (!chargeId) return;
  const { userId, pack, ref } = await paymentOf(await stripe<Charge>("GET", `/charges/${chargeId}`));
  if (userId && pack) await takeBackPack(userId, pack, ref);
  else if (userId) {
    const rows = await query<{ stripe_subscription_id: string }>("SELECT stripe_subscription_id FROM subscriptions WHERE user_id = $1 AND livemode = $2 AND status = ANY($3)", [userId, liveMode(), [...KEEPS_PLAN]]);
    await cancelSubscriptionsOf(userId);
    for (const r of rows) await syncSubscription(r.stripe_subscription_id);
  }
  console.warn(`[stripe] litige ${dispute.id} (${dispute.reason ?? "motif inconnu"}) sur le paiement ${ref}, compte ${userId ?? "inconnu"}`);
  alertAdmins("paiement", dispute.id, new Error(`Paiement contesté auprès de la banque (${dispute.reason ?? "motif inconnu"}), compte ${userId ?? "inconnu"} : ${pack ? "crédits de la recharge repris" : "abonnement arrêté"}. Réponds au litige dans Stripe → Paiements → Litiges.`));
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
    case "charge.refunded":
      await onRefund(obj as unknown as Charge);
      break;
    case "charge.dispute.created":
      await onDispute(obj as unknown as Dispute);
      break;
  }
}
