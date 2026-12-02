import { PLANS, type Billing, type PlanId } from "./plans";

/**
 * The rules of the subscription page (/compte/abonnement), kept apart from Stripe so they can be tested:
 * when a change of offer applies, and the bonus offered once to someone about to cancel.
 */

export type PaidPlan = Exclude<PlanId, "free">;

const RANK: Record<PaidPlan, number> = { trader: 1, advanced: 2, pro: 3 };

/**
 * When a change of offer applies: "now" for a dearer offer (paid at once for the days left, pro rata) or the same
 * offer by the year; "end" for a cheaper offer or the same offer by the month, at the end of the period already paid;
 * null when nothing changes.
 */
export function changeWhen(from: { plan: PaidPlan; billing: Billing }, to: { plan: PaidPlan; billing: Billing }): "now" | "end" | null {
  if (from.plan === to.plan && from.billing === to.billing) return null;
  if (RANK[to.plan] !== RANK[from.plan]) return RANK[to.plan] > RANK[from.plan] ? "now" : "end";
  return to.billing === "year" ? "now" : "end";
}

/** The bonus shown on the cancellation page: a share off the next monthly invoices, once per account. */
export const RETENTION = { percentOff: 50, months: 2 } as const;

/** Stripe's coupon for the bonus: its id carries its terms, so new terms make a new coupon. */
export const retentionCouponId = () => `bl_reste_m${RETENTION.percentOff}_${RETENTION.months}m`;

/** The monthly price with the bonus, rounded to the cent: 7,45 € for Trader. */
export const retentionPrice = (plan: PaidPlan) => Math.round(PLANS[plan].monthly * (100 - RETENTION.percentOff)) / 100;

/**
 * Whether the bonus can be offered: a monthly subscription that is paid up, not already ending, with no change of
 * offer waiting (that change would drop the coupon), and an account that never had it.
 */
export function retentionOpen(s: { billing: Billing; status: string; cancelAtPeriodEnd: boolean; pending: boolean; used: boolean }): boolean {
  return s.billing === "month" && s.status === "active" && !s.cancelAtPeriodEnd && !s.pending && !s.used;
}

/** Why people leave, asked on the cancellation page without being required. */
export const LEAVE_REASONS = ["price", "unused", "missing", "other-tool", "stop-trading", "other"] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];

export const LEAVE_REASON_LABELS: Record<LeaveReason, string> = {
  price: "C'est trop cher pour moi",
  unused: "Je ne m'en sers pas assez",
  missing: "Il me manque une fonction",
  "other-tool": "J'utilise un autre outil",
  "stop-trading": "J'arrête le trading",
  other: "Autre raison",
};
