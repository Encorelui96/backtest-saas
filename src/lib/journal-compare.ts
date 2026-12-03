/**
 * Step 4 of the journal: a setup's real trades against the backtest of the strategy it is tied to,
 * over the same period. Pure functions, no server: the page fetches the backtest and calls these.
 *
 * Two trades are the same when they go the same way and enter within one candle of the strategy's
 * timeframe of each other. Each backtest trade matches at most one journal trade and the reverse.
 */

export type CompareSide = "long" | "short";

/** A closed trade of the journal, as the comparison needs it. */
export interface RealTrade {
  id: string;
  side: CompareSide;
  openedAt: number;
  closedAt: number;
  /** Result in R, net of fees; null when it can't be measured. */
  r: number | null;
  market: string;
}

/** A trade of the backtest report (engine/backtest.ts Trade), as the comparison needs it. */
export interface TestTrade {
  side: CompareSide;
  entryTime: number;
  exitTime: number;
  /** Result in R; null when the strategy has no stop. */
  r: number | null;
}

export interface MatchedPair {
  real: RealTrade;
  test: TestTrade;
  /** Real R minus backtest R: what the execution gained (+) or lost (−) on this trade. null without both R. */
  gapR: number | null;
  /** Real entry minus backtest entry, in ms: positive when the trader came in later. */
  delayMs: number;
}

export interface Block {
  count: number;
  /** Sum of the R that are known; `unknown` counts the trades without one. */
  totalR: number;
  unknown: number;
}

export interface RiskFigures {
  trades: number;
  totalR: number;
  /** Average R per trade with a known R. */
  expectancy: number | null;
  /** Deepest fall of the cumulative R from a peak (the start counts as a peak at 0), as a positive number. */
  maxDrawdownR: number;
  longestLosingStreak: number;
}

export interface Comparison {
  matched: MatchedPair[];
  /** Signals the backtest took and the journal doesn't have. */
  missed: TestTrade[];
  /** Journal trades the backtest didn't take. */
  extra: RealTrade[];
  blocks: { matchedReal: Block; matchedTest: Block; missed: Block; extra: Block };
  real: RiskFigures;
  test: RiskFigures;
  /** Average gap on the matched trades with both R: the cost (−) or gain (+) of the execution. */
  averageGapR: number | null;
}

/** Below this many real trades, the comparison is shown as an indication only (like the rest of the journal). */
export const MIN_COMPARE_SAMPLE = 30;

const round2 = (x: number) => Math.round(x * 100) / 100;

function block(rs: (number | null)[]): Block {
  const known = rs.filter((r): r is number => r !== null && Number.isFinite(r));
  return { count: rs.length, totalR: round2(known.reduce((a, b) => a + b, 0)), unknown: rs.length - known.length };
}

/** Figures of a sequence of results in R, read in the order given (closing order). */
export function riskFigures(rs: (number | null)[]): RiskFigures {
  const known = rs.filter((r): r is number => r !== null && Number.isFinite(r));
  let cum = 0;
  let peak = 0;
  let dd = 0;
  let streak = 0;
  let longest = 0;
  for (const r of known) {
    cum += r;
    peak = Math.max(peak, cum);
    dd = Math.max(dd, peak - cum);
    streak = r < 0 ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  return {
    trades: rs.length,
    totalR: round2(cum),
    expectancy: known.length ? round2(cum / known.length) : null,
    maxDrawdownR: round2(dd),
    longestLosingStreak: longest,
  };
}

/**
 * Pairs the journal's trades with the backtest's: same side, entries at most `toleranceMs` apart
 * (one candle of the strategy). The closest entries are paired first, so a trade never takes the
 * neighbour of a better match.
 */
export function compareToBacktest(real: RealTrade[], test: TestTrade[], toleranceMs: number): Comparison {
  const candidates: { i: number; j: number; d: number }[] = [];
  const byTime = [...test.keys()].sort((a, b) => test[a].entryTime - test[b].entryTime);
  const times = byTime.map((j) => test[j].entryTime);
  for (let i = 0; i < real.length; i++) {
    const t = real[i].openedAt;
    // First backtest entry at or after t - tolerance, then every one up to t + tolerance.
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < t - toleranceMs) lo = mid + 1;
      else hi = mid;
    }
    for (let k = lo; k < times.length && times[k] <= t + toleranceMs; k++) {
      const j = byTime[k];
      if (test[j].side === real[i].side) candidates.push({ i, j, d: Math.abs(times[k] - t) });
    }
  }
  candidates.sort((a, b) => a.d - b.d || a.i - b.i || a.j - b.j);
  const realUsed = new Set<number>();
  const testUsed = new Set<number>();
  const pairs: MatchedPair[] = [];
  for (const c of candidates) {
    if (realUsed.has(c.i) || testUsed.has(c.j)) continue;
    realUsed.add(c.i);
    testUsed.add(c.j);
    const a = real[c.i];
    const b = test[c.j];
    pairs.push({ real: a, test: b, gapR: a.r !== null && b.r !== null ? round2(a.r - b.r) : null, delayMs: a.openedAt - b.entryTime });
  }
  pairs.sort((x, y) => x.real.openedAt - y.real.openedAt);
  const missed = test.filter((_, j) => !testUsed.has(j)).sort((a, b) => a.entryTime - b.entryTime);
  const extra = real.filter((_, i) => !realUsed.has(i)).sort((a, b) => a.openedAt - b.openedAt);
  const gaps = pairs.map((p) => p.gapR).filter((g): g is number => g !== null);
  const realInOrder = [...real].sort((a, b) => a.closedAt - b.closedAt);
  const testInOrder = [...test].sort((a, b) => a.exitTime - b.exitTime);
  return {
    matched: pairs,
    missed,
    extra,
    blocks: {
      matchedReal: block(pairs.map((p) => p.real.r)),
      matchedTest: block(pairs.map((p) => p.test.r)),
      missed: block(missed.map((t) => t.r)),
      extra: block(extra.map((t) => t.r)),
    },
    real: riskFigures(realInOrder.map((t) => t.r)),
    test: riskFigures(testInOrder.map((t) => t.r)),
    averageGapR: gaps.length ? round2(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
  };
}

/** "2026-11-27" in UTC, the form of a backtest's start and end dates. */
export function utcDay(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * The backtest period that covers the journal's trades: from the day of the first entry to the day
 * of the last exit, both in UTC (the backtest reads its dates in UTC).
 */
export function comparePeriod(trades: { openedAt: number; closedAt: number }[]): { startDate: string; endDate: string } | null {
  if (!trades.length) return null;
  const from = Math.min(...trades.map((t) => t.openedAt));
  const to = Math.max(...trades.map((t) => t.closedAt));
  return { startDate: utcDay(from), endDate: utcDay(Math.max(to, from + 86_400_000)) };
}

/** Upper-case letters and digits only: "US100.cash" → "US100CASH", "eur/usd" → "EURUSD". */
export function marketKey(market: string): string {
  return market.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Whether a journal market looks like the backtest's symbol: the same letters, or one inside the
 * other (a broker suffix: "XAUUSD.r", "EURUSDm"). The comparison only warns when none does.
 */
export function sameMarket(journalMarket: string, symbol: string): boolean {
  const a = marketKey(journalMarket);
  const b = marketKey(symbol);
  if (!a || !b) return false;
  return a === b || a.startsWith(b) || b.startsWith(a);
}
