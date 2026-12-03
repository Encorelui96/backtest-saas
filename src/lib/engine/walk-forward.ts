import type { Candles, Interval } from "../types";
import type { BacktestConfig, Strategy } from "../strategy/schema";
import { runBacktest } from "./backtest";
import { SeriesContext } from "./evaluate";
import { roundKnob, strategyKnobs, type Progress } from "./robustness";
import { WF_MAX_KNOBS, type WfObjective, type WfSettings } from "./walk-forward-settings";

export { WF_FOLDS, WF_MAX_KNOBS, WF_OBJECTIVES, type WfObjective, type WfSettings } from "./walk-forward-settings";

/**
 * Parameter optimization checked by walk-forward (Pro plan). The period is cut into a study window and the
 * test window that follows it, `folds` times, each pair one test window later: in each study window the best
 * combination of the chosen settings is picked, then measured on the next test window, which it has never
 * seen. The test windows put end to end give the result an optimized strategy would have had in real life.
 *
 * Each combination is run once over the whole period, and its trades are cut by entry time (like the
 * 70 / 30 split of the report), each window compounding its trades' returns from a fresh start.
 */

/** The values tried for each chosen setting, as shares of its tested value. */
export const WF_FACTORS = [0.5, 0.75, 1, 1.25, 1.5];
/** A study window is this many test windows long. */
export const WF_IS_RATIO = 3;
/** Trades a study window needs before a combination can be picked from it. */
export const WF_MIN_TRADES = 5;
/** Below this many trades in the test windows put together, no verdict. */
export const WF_MIN_OOS_TRADES = 30;
/** A profit factor without any loss counts as this much, so a lucky short window can't win by itself. */
const PF_CAP = 10;

/** Half-open time ranges [from, to), in ms. */
export interface WfWindow {
  isFrom: number;
  isTo: number;
  oosFrom: number;
  oosTo: number;
}

export interface WfTrade {
  entryTime: number;
  pnlPercent: number;
  r: number | null;
}

export interface WfRun {
  values: number[];
  trades: WfTrade[];
}

export interface WfStats {
  trades: number;
  winRate: number;
  returnPercent: number;
  maxDrawdownPercent: number;
  /** null without a losing trade. */
  profitFactor: number | null;
  /** Average trade in R when every trade has one, else null. */
  avgR: number | null;
  avgPercent: number;
}

export interface WfFold extends WfWindow {
  /** The combination picked in the study window. */
  values: number[];
  /** No combination had WF_MIN_TRADES in the study window: the tested values were kept. */
  fallback: boolean;
  is: WfStats;
  oos: WfStats;
  /** The tested values on the same test window, for comparison. */
  baseOos: WfStats;
}

export type WfVerdict = "robust" | "fragile" | "losing" | "few";

export interface WfResult {
  settings: WfSettings;
  knobs: { label: string; base: number; values: number[] }[];
  folds: WfFold[];
  /** The test windows put end to end, with the combinations picked. */
  oos: WfStats;
  /** The tested values over the same span. */
  base: WfStats;
  /** Test-window return per day over study-window return per day, 0 to 1 and more; null when the study windows lost. */
  efficiency: number | null;
  profitableFolds: number;
  /** Different combinations picked from one window to the next. */
  distinct: number;
  verdict: WfVerdict;
  /** Every combination over the whole span of the windows. */
  grid: { values: number[]; trades: number; returnPercent: number }[];
}

export function wfWindows(from: number, to: number, folds: number, ratio = WF_IS_RATIO): WfWindow[] {
  const end = to + 1;
  const step = (end - from) / (folds + ratio);
  return Array.from({ length: folds }, (_, i) => {
    const isFrom = Math.round(from + i * step);
    const isTo = Math.round(from + (i + ratio) * step);
    return { isFrom, isTo, oosFrom: isTo, oosTo: i === folds - 1 ? end : Math.round(from + (i + ratio + 1) * step) };
  });
}

export function wfStats(trades: WfTrade[]): WfStats {
  let eq = 1;
  let peak = 1;
  let dd = 0;
  let gains = 0;
  let losses = 0;
  for (const t of trades) {
    eq *= 1 + t.pnlPercent / 100;
    peak = Math.max(peak, eq);
    dd = Math.max(dd, (peak - eq) / peak);
    if (t.pnlPercent > 0) gains += t.pnlPercent;
    else losses -= t.pnlPercent;
  }
  const n = trades.length;
  const allR = n > 0 && trades.every((t) => t.r !== null);
  return {
    trades: n,
    winRate: n ? (trades.filter((t) => t.pnlPercent > 0).length / n) * 100 : 0,
    returnPercent: (eq - 1) * 100,
    maxDrawdownPercent: dd * 100,
    profitFactor: losses > 0 ? gains / losses : null,
    avgR: allR ? trades.reduce((a, t) => a + t.r!, 0) / n : null,
    avgPercent: n ? trades.reduce((a, t) => a + t.pnlPercent, 0) / n : 0,
  };
}

const inWindow = (trades: WfTrade[], from: number, to: number) => trades.filter((t) => t.entryTime >= from && t.entryTime < to);

function score(s: WfStats, objective: WfObjective): number {
  if (objective === "return") return s.returnPercent;
  if (objective === "profitFactor") return s.profitFactor ?? (s.returnPercent > 0 ? PF_CAP : 0);
  return s.avgR ?? s.avgPercent;
}

/** The walk-forward from runs already computed: `base` is the index of the tested values among `runs`. */
export function walkForwardFromRuns(runs: WfRun[], base: number, windows: WfWindow[], objective: WfObjective): Omit<WfResult, "settings" | "knobs"> {
  const picks: number[] = [];
  const folds: WfFold[] = windows.map((w) => {
    let pick = -1;
    let best = -Infinity;
    runs.forEach((run, i) => {
      const s = wfStats(inWindow(run.trades, w.isFrom, w.isTo));
      if (s.trades < WF_MIN_TRADES) return;
      const v = score(s, objective);
      // A tie keeps the tested values, else the first combination found.
      if (v > best || (v === best && i === base)) {
        best = v;
        pick = i;
      }
    });
    const fallback = pick === -1;
    picks.push(fallback ? base : pick);
    const run = runs[fallback ? base : pick];
    return {
      ...w,
      values: run.values,
      fallback,
      is: wfStats(inWindow(run.trades, w.isFrom, w.isTo)),
      oos: wfStats(inWindow(run.trades, w.oosFrom, w.oosTo)),
      baseOos: wfStats(inWindow(runs[base].trades, w.oosFrom, w.oosTo)),
    };
  });
  const picked = windows.flatMap((w, i) => inWindow(runs[picks[i]].trades, w.oosFrom, w.oosTo));
  const first = windows[0];
  const last = windows[windows.length - 1];
  const oos = wfStats(picked);
  const day = 86_400_000;
  const isRate = folds.reduce((a, f) => a + f.is.returnPercent / Math.max(1, (f.isTo - f.isFrom) / day), 0);
  const oosRate = folds.reduce((a, f) => a + f.oos.returnPercent / Math.max(1, (f.oosTo - f.oosFrom) / day), 0);
  const efficiency = isRate > 0 ? oosRate / isRate : null;
  const profitableFolds = folds.filter((f) => f.oos.returnPercent > 0).length;
  const verdict: WfVerdict =
    oos.trades < WF_MIN_OOS_TRADES
      ? "few"
      : oos.returnPercent <= 0
        ? "losing"
        : efficiency !== null && efficiency >= 0.5 && profitableFolds / folds.length >= 0.6
          ? "robust"
          : "fragile";
  return {
    folds,
    oos,
    base: wfStats(inWindow(runs[base].trades, first.oosFrom, last.oosTo)),
    efficiency,
    profitableFolds,
    distinct: new Set(folds.map((f) => f.values.join("|"))).size,
    verdict,
    grid: runs.map((r) => {
      const s = wfStats(inWindow(r.trades, first.isFrom, last.oosTo));
      return { values: r.values, trades: s.trades, returnPercent: s.returnPercent };
    }),
  };
}

/** Every combination of the values, the first setting varying slowest. */
export function combinations(axes: number[][]): number[][] {
  return axes.reduce<number[][]>((acc, values) => acc.flatMap((head) => values.map((v) => [...head, v])), [[]]);
}

/** The values tried for a setting: its tested value exactly, and the shares of it rounded like the report's variants. */
export function wfValues(base: number, integer: boolean): number[] {
  return [...new Set(WF_FACTORS.map((f) => (f === 1 ? base : roundKnob(base * f, integer))))].sort((a, b) => a - b);
}

export async function walkForward(
  candles: Candles,
  startIndex: number,
  strategy: Strategy,
  config: BacktestConfig,
  higher: Partial<Record<Interval, Candles>>,
  settings: WfSettings,
  onProgress?: Progress,
): Promise<WfResult> {
  const all = strategyKnobs(strategy);
  const chosen = [...new Set(settings.knobs)].map((i) => all[i]).filter((k) => k !== undefined);
  if (!chosen.length || chosen.length > WF_MAX_KNOBS) throw new Error("Réglages à optimiser invalides");
  const ctx = new SeriesContext(candles, strategy.interval, strategy.timezone);
  for (const [tf, htf] of Object.entries(higher)) ctx.attachHigherTimeframe(tf as Interval, htf);

  const axes = chosen.map((k) => wfValues(k.base, k.integer));
  const combos = combinations(axes);
  const runs: WfRun[] = [];
  for (const [i, values] of combos.entries()) {
    const s = structuredClone(strategy);
    chosen.forEach((k, j) => k.apply(s, values[j]));
    // Scoped: each combination's own series are dropped once its trades are kept, so memory stays flat.
    const trades = ctx.scoped(() => runBacktest(candles, s, config, ctx, startIndex).trades.map((t) => ({ entryTime: t.entryTime, pnlPercent: t.pnlPercent, r: t.r })));
    runs.push({ values, trades });
    await onProgress?.((i + 1) / combos.length);
    // A breath between runs: the worker also answers the Telegram bot and the alerts in this process.
    await new Promise((r) => setTimeout(r, 0));
  }
  const base = combos.findIndex((vs) => vs.every((v, j) => v === chosen[j].base));
  const windows = wfWindows(candles.t[startIndex], candles.t[candles.t.length - 1], settings.folds);
  return {
    settings,
    knobs: chosen.map((k, j) => ({ label: k.label, base: k.base, values: axes[j] })),
    ...walkForwardFromRuns(runs, base, windows, settings.objective),
  };
}
