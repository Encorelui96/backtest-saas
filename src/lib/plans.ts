import { currentLang, formatEuros, type Lang } from "@/lib/i18n";
import type { IndicatorTier } from "./strategy/schema";
import type { Interval } from "./types";

/**
 * The offers, shared by the quotas (server) and the pricing page (browser).
 * Prices are what a customer pays, VAT included (TTC): the customers are individuals.
 */

export type PlanId = "free" | "trader" | "advanced" | "pro";
export type Billing = "month" | "year";

export interface Plan {
  id: PlanId;
  label: string;
  /** One line on who the offer is for. */
  pitch: string;
  /** Euros per month when paid monthly. */
  monthly: number;
  /** Euros per year when paid yearly: two months free. */
  yearly: number;
  backtestsPerMonth: number;
  aiPerMonth: number;
  /** Shortest strategy timeframe allowed. */
  minInterval: Interval;
  /** How far back from today a backtest can start, in days; null for the whole history. */
  historyDays: number | null;
  /** Following strategies on the Live page. Plain charts stay open to all. */
  live: boolean;
  /** The detail of the robustness checks and the side-by-side prop firm comparison. */
  advanced: boolean;
  /** The paid indicators it opens (strategy/schema): 1 = Heikin Ashi, Stoch RSI, Aroon, CMF; 2 = also market structure, FVG, divergences. */
  indicatorTier: IndicatorTier;
  /** Backtests running or waiting at the same time. */
  concurrentJobs: number;
  alerts: number;
  /** Accounts in the trading journal: one to discover it, several to follow a real account, a demo and a challenge side by side. */
  journalAccounts: number;
  /**
   * The journal's full dashboard: R curve, drawdown, streaks, analyses and cost of mistakes. Every plan
   * keeps the trades, the plan checks, the error register, the basic figures and the calendar.
   */
  journalDashboard: boolean;
  /** Screenshots of a platform the AI reads into journal trades, per month; null: no monthly limit. Counted apart from the strategy translations. */
  journalCaptures: number | null;
  /** Chart images kept with the journal's trades and notes, in all. */
  journalImages: number;
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    label: "Découverte",
    pitch: "Pour découvrir le backtest et tester tes premières idées.",
    monthly: 0,
    yearly: 0,
    backtestsPerMonth: 30,
    aiPerMonth: 5,
    minInterval: "15m",
    historyDays: 365,
    live: false,
    advanced: false,
    indicatorTier: 0,
    concurrentJobs: 1,
    alerts: 0,
    journalAccounts: 1,
    journalDashboard: false,
    journalCaptures: 5,
    journalImages: 20,
  },
  trader: {
    id: "trader",
    label: "Trader",
    pitch: "Pour tester sérieusement, y compris le scalp et le day trading.",
    monthly: 14.9,
    yearly: 149,
    backtestsPerMonth: 150,
    aiPerMonth: 60,
    minInterval: "1m",
    historyDays: null,
    live: true,
    advanced: true,
    indicatorTier: 1,
    concurrentJobs: 2,
    alerts: 5,
    journalAccounts: 20,
    journalDashboard: true,
    journalCaptures: 150,
    journalImages: 750,
  },
  advanced: {
    id: "advanced",
    label: "Avancé",
    pitch: "Pour aller plus loin : les indicateurs avancés et plus de tests chaque mois.",
    monthly: 29,
    yearly: 290,
    backtestsPerMonth: 500,
    aiPerMonth: 120,
    minInterval: "1m",
    historyDays: null,
    live: true,
    advanced: true,
    indicatorTier: 2,
    concurrentJobs: 3,
    alerts: 10,
    journalAccounts: 20,
    journalDashboard: true,
    journalCaptures: 400,
    journalImages: 2000,
  },
  pro: {
    id: "pro",
    label: "Pro",
    pitch: "Pour ceux qui testent tous les jours ou préparent un challenge prop firm.",
    monthly: 49,
    yearly: 490,
    backtestsPerMonth: 1500,
    // About 15 to 25 € of AI at most on a 49 € plan; recharges cover the heavy months.
    aiPerMonth: 250,
    minInterval: "1m",
    historyDays: null,
    live: true,
    advanced: true,
    indicatorTier: 2,
    concurrentJobs: 4,
    alerts: 30,
    journalAccounts: 50,
    journalDashboard: true,
    // A ceiling all the same: each reading is a paid AI call.
    journalCaptures: 1000,
    journalImages: 5000,
  },
};

export const PAID_PLANS = [PLANS.trader, PLANS.advanced, PLANS.pro];

/**
 * The promotional code of the moment, for a first subscription only, until `endsAt` (Paris time):
 * - monthly: a share off the first month(s), then the usual price;
 * - yearly: a larger share off the first year, per offer, so the yearly billing stays the better deal.
 * Pro keeps a smaller yearly share: its AI quota is the largest, so a heavy Pro user would cost
 * more than a 60 % cheaper year brings.
 * To end it early or start the next one, change these values: Stripe's coupons are made from them.
 */
export const PROMO = {
  code: "NOEL",
  /** The first moment the code no longer works: 5 January 2027 at midnight, Paris. */
  endsAt: "2027-01-05T00:00:00+01:00",
  month: { percentOff: 50, months: 1 },
  year: { trader: 60, advanced: 60, pro: 50 } as Record<Exclude<PlanId, "free">, number>,
} as const;

/** The share off for an offer and a billing with the code; 0 for the free offer. */
export function promoPercent(plan: PlanId, billing: Billing) {
  if (plan === "free") return 0;
  return billing === "year" ? PROMO.year[plan] : PROMO.month.percentOff;
}

/** The largest share the code gives, for the headline: "jusqu'à −60 %". */
export const promoBest = () => Math.max(PROMO.month.percentOff, ...Object.values(PROMO.year));

/** Whether the code still works at `now`. */
export const promoActive = (now = Date.now()) => now < Date.parse(PROMO.endsAt);

/** Whether `typed` is the code of the moment: any case, accents and spaces around ignored ("Noël" works). */
export const isPromoCode = (typed: string | null | undefined) =>
  (typed ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase() === PROMO.code;

/** What the first payment costs with the code (the first month, or the first year), rounded to the cent. */
export const promoPrice = (p: Plan, billing: Billing) =>
  Math.round((billing === "year" ? p.yearly : p.monthly) * (100 - promoPercent(p.id, billing))) / 100;

/** The last day the code works, for the messages: "4 janvier". */
export const promoLastDay = () => new Date(Date.parse(PROMO.endsAt) - 1);

/**
 * The offer priced on request. Not a plan: it has no quota of its own, the
 * accounts it covers stay on the plans above.
 */
export const ENTERPRISE = {
  label: "Entreprise",
  pitch: "Pour une équipe, une formation ou une société qui a besoin de plus que l'offre Pro.",
  perks: [
    "L'offre Pro pour chaque membre de ton équipe",
    "Des quotas adaptés à ton volume de tests",
    "Un seul devis et une seule facture pour ta société",
    "Un interlocuteur direct pour la prise en main",
  ],
};

/** A pre-filled e-mail asking for a quote. */
export function quoteHref(email: string, subject: string, lines: string[]) {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join("\n"))}`;
}

const DAY = 86_400_000;

/**
 * The first day a plan can test, at midnight UTC since test periods are whole
 * days; null when the whole history is open. Counted from today, so a long
 * history can't be rebuilt one year at a time.
 */
export function earliestStart(plan: Plan, now = Date.now()): number | null {
  return plan.historyDays === null ? null : Math.floor(now / DAY) * DAY - plan.historyDays * DAY;
}

/** Moves a "YYYY-MM-DD" start date forward to what the plan allows. */
export function clampStartDate(startDate: string, plan: Plan, now = Date.now()) {
  const earliest = earliestStart(plan, now);
  if (earliest === null || Date.parse(startDate) >= earliest) return startDate;
  return new Date(earliest).toISOString().slice(0, 10);
}

/** The plan's history in months, for the messages: 12 for 365 days. */
export function historyMonths(plan: Plan) {
  return plan.historyDays === null ? null : Math.round(plan.historyDays / 30.44);
}

export type CreditKind = "ai" | "backtest";
export type PackId = "ai50" | "bt100" | "combo";

/**
 * One-off recharges, for when the month's quota runs out before the month
 * does. Credits never expire and are only used once the monthly quota is spent.
 * Priced above their cost: an AI translation costs about 5 to 10 cents.
 */
export interface Pack {
  id: PackId;
  label: string;
  price: number;
  credits: Partial<Record<CreditKind, number>>;
}

export const PACKS: Pack[] = [
  { id: "ai50", label: "+50 traductions par l'IA", price: 9, credits: { ai: 50 } },
  { id: "bt100", label: "+100 backtests", price: 5, credits: { backtest: 100 } },
  { id: "combo", label: "+50 traductions et +100 backtests", price: 12, credits: { ai: 50, backtest: 100 } },
];

export const PACK_BY_ID = Object.fromEntries(PACKS.map((p) => [p.id, p])) as Record<PackId, Pack>;

/** "12,50 €" or "€12.50", in the language of the page by default. */
export function euros(n: number, lang: Lang = currentLang()) {
  return formatEuros(n, lang);
}
