import { localTime, minutesOf } from "./journal";
import { PROP_PRESETS } from "./engine/propfirm";
import { PROP_FIRMS, PROP_FIRMS_CHECKED } from "./prop-firms";

/**
 * Step 5 of the journal: a prop firm challenge followed on its journal account. The trader enters the
 * firm's rules; the journal works out from the closed trades what is left for the day and overall,
 * how far the target is, and the days counted. Pure functions, used by the page and by the server.
 *
 * Only closed trades count: the journal doesn't see the open positions' floating result, which the
 * firms do count. The page says so.
 */

export interface ChallengeRules {
  /** The step being taken: "Phase 1", "Vérification"… */
  phase: string;
  /** Profit to reach in this step, % of the starting capital. */
  targetPct: number;
  /** Loss allowed in a day, % of the starting capital, from the balance at the daily reset; null: no such rule. */
  dailyLossPct: number | null;
  /** Loss allowed overall, % of the starting capital; null: no such rule. */
  totalLossPct: number | null;
  /** "static": the floor stays at capital − max loss. "trailing": it rises with the best end-of-day balance, never down. */
  lossType: "static" | "trailing";
  /** Trading days (days with a trade opened) needed before the step can pass; null: none. */
  minDays: number | null;
  /** Time zone and hour of the firm's daily reset. */
  resetZone: string;
  resetTime: string;
}

export const DEFAULT_CHALLENGE: ChallengeRules = {
  phase: "Phase 1",
  targetPct: 10,
  dailyLossPct: 5,
  totalLossPct: 10,
  lossType: "static",
  minDays: 4,
  resetZone: "Europe/Prague",
  resetTime: "00:00",
};

/** The challenges the app knows, one entry per step, to fill the form in: always to check on the firm's own site. */
export interface ChallengePreset {
  id: string;
  label: string;
  rules: ChallengeRules;
}

export const CHALLENGE_PRESETS_CHECKED = PROP_FIRMS_CHECKED;

export function challengePresets(): ChallengePreset[] {
  const out: ChallengePreset[] = [];
  const add = (id: string, name: string, r: (typeof PROP_PRESETS)[number]) =>
    r.phases.forEach((p, i) =>
      out.push({
        id: `${id}:${i}`,
        label: r.phases.length > 1 ? `${name} · ${p.name}` : name,
        rules: {
          phase: p.name,
          targetPct: p.targetPercent,
          dailyLossPct: r.maxDailyLossPercent,
          totalLossPct: r.maxTotalLossPercent,
          lossType: r.maxLossType === "eod-trailing" ? "trailing" : "static",
          minDays: r.minDays || null,
          resetZone: r.dayZone,
          resetTime: "00:00",
        },
      }),
    );
  for (const f of PROP_FIRMS) add(f.id, `${f.firm} ${f.program}`, f.rules);
  PROP_PRESETS.forEach((r, i) => add(`preset-${i}`, r.name, r));
  return out;
}

export interface ChallengeTrade {
  openedAt: number;
  closedAt: number | null;
  /** Result in the account's currency, net of fees, once closed. */
  amount: number | null;
}

export interface ChallengeState {
  balance: number;
  profit: number;
  target: number;
  /** Profit over target: 1 or more once reached. */
  progress: number;
  /** The current trading day, after the firm's reset. */
  day: string;
  dayResult: number;
  dailyLimit: number | null;
  /** Share of the day's loss limit used, 0 when the day is up. */
  dailyUsed: number | null;
  /** What can still be lost today before breaking the daily rule. */
  dailyLeft: number | null;
  /** The balance the account may not go under. */
  floor: number | null;
  totalLeft: number | null;
  daysCounted: number;
  minDays: number | null;
  /** The first rule broken, with its trading day. */
  breach: { rule: "daily" | "total"; day: string } | null;
  /** Target reached with the days needed, and no rule broken. */
  passed: boolean;
  /** The daily alert: 50 and 80 % of the day's limit used, 100 when it is reached. */
  alert: 0 | 50 | 80 | 100;
}

/**
 * The firm's trading day of a moment, in the reset's time zone. A morning reset starts the day of its
 * date; an afternoon or evening one (17:00 in New York, the forex way) starts the next date's day.
 */
export function tradingDay(t: number, rules: Pick<ChallengeRules, "resetZone" | "resetTime">): string {
  const reset = minutesOf(rules.resetTime) ?? 0;
  const shift = reset >= 720 ? 1440 - reset : -reset;
  return localTime(t + shift * 60_000, rules.resetZone).day;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Where the challenge stands at `now`, from the starting capital and the account's trades. */
export function challengeState(capital: number, rules: ChallengeRules, trades: ChallengeTrade[], now: number): ChallengeState {
  const closed = trades
    .filter((t): t is ChallengeTrade & { closedAt: number; amount: number } => t.closedAt !== null && t.amount !== null && Number.isFinite(t.amount))
    .sort((a, b) => a.closedAt - b.closedAt);
  const dailyLimit = rules.dailyLossPct !== null ? (capital * rules.dailyLossPct) / 100 : null;
  const totalLimit = rules.totalLossPct !== null ? (capital * rules.totalLossPct) / 100 : null;

  // Day by day, in closing order: each day's result, the breaches, and the trailing floor.
  const byDay = new Map<string, number>();
  for (const t of closed) {
    const d = tradingDay(t.closedAt, rules);
    byDay.set(d, (byDay.get(d) ?? 0) + t.amount);
  }
  let balance = capital;
  let bestClose = capital;
  let floor = totalLimit !== null ? capital - totalLimit : null;
  let breach: ChallengeState["breach"] = null;
  const today = tradingDay(now, rules);
  for (const d of [...byDay.keys()].sort()) {
    const result = byDay.get(d)!;
    balance += result;
    if (!breach && dailyLimit !== null && result <= -dailyLimit) breach = { rule: "daily", day: d };
    if (!breach && floor !== null && balance <= floor) breach = { rule: "total", day: d };
    // A day is over once a later one starts (today isn't): a trailing floor follows its closing balance, never down.
    if (d < today && rules.lossType === "trailing" && totalLimit !== null && balance > bestClose) {
      bestClose = balance;
      floor = bestClose - totalLimit;
    }
  }
  const dayResult = byDay.get(today) ?? 0;
  const profit = balance - capital;
  const target = (capital * rules.targetPct) / 100;
  const dailyUsed = dailyLimit ? Math.max(0, -dayResult) / dailyLimit : null;
  const daysCounted = new Set(trades.map((t) => tradingDay(t.openedAt, rules))).size;
  const used = dailyUsed ?? 0;
  return {
    balance: round2(balance),
    profit: round2(profit),
    target: round2(target),
    progress: target > 0 ? Math.max(0, profit) / target : 0,
    day: today,
    dayResult: round2(dayResult),
    dailyLimit: dailyLimit === null ? null : round2(dailyLimit),
    dailyUsed,
    dailyLeft: dailyLimit === null ? null : round2(dailyLimit + dayResult),
    floor: floor === null ? null : round2(floor),
    totalLeft: floor === null ? null : round2(balance - floor),
    daysCounted,
    minDays: rules.minDays,
    breach,
    passed: !breach && profit >= target && target > 0 && daysCounted >= (rules.minDays ?? 0),
    alert: used >= 1 ? 100 : used >= 0.8 ? 80 : used >= 0.5 ? 50 : 0,
  };
}

/**
 * Whether a trade opened at `openedAt` breaks the challenge's limits as they stood then: the day's
 * loss already at its limit, or the balance already at the floor. For the plan's automatic checks.
 */
export function challengeLimitReached(capital: number, rules: ChallengeRules, others: ChallengeTrade[], openedAt: number): boolean {
  const before = others.filter((t) => t.closedAt !== null && t.closedAt <= openedAt);
  const s = challengeState(capital, rules, before, openedAt);
  return (s.dailyLeft !== null && s.dailyLeft <= 0) || (s.totalLeft !== null && s.totalLeft <= 0) || s.breach !== null;
}
