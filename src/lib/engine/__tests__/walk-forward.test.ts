import { describe, expect, it } from "vitest";
import { rowsToCandles, type CandleRow } from "../../types";
import { defaultConfig, defaultStrategy, num, operand, type Strategy } from "../../strategy/schema";
import { strategyKnobs } from "../robustness";
import { combinations, walkForward, walkForwardFromRuns, wfStats, wfValues, wfWindows, type WfRun, type WfTrade } from "../walk-forward";

const DAY = 86_400_000;
const T0 = Date.UTC(2024, 0, 1);

const trade = (day: number, pnlPercent: number, r: number | null = pnlPercent): WfTrade => ({ entryTime: T0 + day * DAY, pnlPercent, r });

describe("windows", () => {
  it("cuts the period into study windows three times as long as the test windows that tile its end", () => {
    const w = wfWindows(T0, T0 + 80 * DAY - 1, 5);
    expect(w).toHaveLength(5);
    expect(w[0]).toEqual({ isFrom: T0, isTo: T0 + 30 * DAY, oosFrom: T0 + 30 * DAY, oosTo: T0 + 40 * DAY });
    expect(w[4].oosTo).toBe(T0 + 80 * DAY);
    for (let i = 1; i < 5; i++) expect(w[i].oosFrom).toBe(w[i - 1].oosTo);
  });
});

describe("stats", () => {
  it("compounds the returns and measures the drawdown, the profit factor and R", () => {
    const s = wfStats([trade(0, 10), trade(1, -10), trade(2, 5)]);
    expect(s.trades).toBe(3);
    expect(s.returnPercent).toBeCloseTo(3.95);
    expect(s.maxDrawdownPercent).toBeCloseTo(10);
    expect(s.profitFactor).toBeCloseTo(1.5);
    expect(s.avgR).toBeCloseTo(5 / 3);
    expect(wfStats([trade(0, 1, null)]).avgR).toBeNull();
    expect(wfStats([]).returnPercent).toBe(0);
  });
});

describe("grid", () => {
  it("tries the tested value exactly and shares of it", () => {
    expect(wfValues(20, true)).toEqual([10, 15, 20, 25, 30]);
    expect(wfValues(0.123, false)).toContain(0.123);
    expect(combinations([[1, 2], [3, 4, 5]])).toEqual([[1, 3], [1, 4], [1, 5], [2, 3], [2, 4], [2, 5]]);
  });
});

describe("walkForwardFromRuns", () => {
  const windows = wfWindows(T0, T0 + 80 * DAY - 1, 5);
  // One trade a day. "Early" shines in the first study windows, then loses; "steady" earns a little every day.
  const run = (values: number[], pnl: (day: number) => number): WfRun => ({ values, trades: Array.from({ length: 80 }, (_, d) => trade(d, pnl(d))) });
  const steady = run([20], () => 0.2);
  const early = run([10], (d) => (d < 35 ? 1 : -0.5));
  const flat = run([30], () => 0);

  it("picks the best combination in each study window and measures it on the next test window only", () => {
    const res = walkForwardFromRuns([early, steady, flat], 1, windows, "return");
    expect(res.folds[0].values).toEqual([10]);
    expect(res.folds[0].oos.returnPercent).toBeGreaterThan(0);
    expect(res.folds[4].values).toEqual([20]);
    expect(res.folds.every((f) => f.oos.trades === 10)).toBe(true);
    expect(res.oos.trades).toBe(50);
    expect(res.base.trades).toBe(50);
    expect(res.distinct).toBe(2);
    expect(res.grid).toHaveLength(3);
  });

  it("says robust when the test windows keep most of the study result", () => {
    const res = walkForwardFromRuns([steady, flat], 0, windows, "return");
    expect(res.verdict).toBe("robust");
    expect(res.efficiency).toBeCloseTo(1, 1);
    expect(res.profitableFolds).toBe(5);
  });

  it("says losing when the picks lose out of sample, and keeps the tested values when no window has enough trades", () => {
    const losing = run([10], (d) => (d % 10 < 7 ? 1 : -3));
    const res = walkForwardFromRuns([losing], 0, windows, "return");
    expect(res.verdict).not.toBe("robust");
    const sparse: WfRun = { values: [10], trades: [trade(1, 1), trade(50, 1)] };
    const few = walkForwardFromRuns([sparse], 0, windows, "profitFactor");
    expect(few.folds.every((f) => f.fallback)).toBe(true);
    expect(few.verdict).toBe("few");
  });
});

describe("walkForward", () => {
  function candles(n: number) {
    let price = 100;
    const closes = Array.from({ length: n }, (_, i) => (price *= 1 + Math.sin(i / 9) * 0.01));
    const rows: CandleRow[] = closes.map((c, i) => {
      const o = i === 0 ? c : closes[i - 1];
      return { t: T0 + i * 3_600_000, o, h: Math.max(o, c) + 0.2, l: Math.min(o, c) - 0.2, c, v: 1 };
    });
    return rowsToCandles(rows);
  }

  it("runs every combination of the chosen settings and keeps the strategy untouched", async () => {
    const s: Strategy = {
      ...defaultStrategy(),
      interval: "1h",
      entryLong: [{ conditions: [{ left: operand("rsi", { period: 4 }), op: "<", right: num(30) }] }],
      exitLong: [{ conditions: [{ left: operand("rsi", { period: 4 }), op: ">", right: num(70) }] }],
      stop: { type: "atr", value: 3, atrPeriod: 14 },
      takeProfit: { type: "none", value: null, atrPeriod: null },
    };
    const before = JSON.stringify(s);
    const knobs = strategyKnobs(s);
    const period = knobs.findIndex((k) => k.label.startsWith("Période RSI"));
    const stop = knobs.findIndex((k) => k.label.startsWith("Stop"));
    let progress = 0;
    const res = await walkForward(candles(3000), 200, s, defaultConfig(), {}, { knobs: [period, stop], folds: 4, objective: "expectancy" }, (d) => {
      progress = d;
    });
    expect(res.knobs.map((k) => k.base)).toEqual([4, 3]);
    expect(res.grid).toHaveLength(res.knobs[0].values.length * res.knobs[1].values.length);
    expect(res.folds).toHaveLength(4);
    expect(progress).toBe(1);
    expect(JSON.stringify(s)).toBe(before);
    expect(["robust", "fragile", "losing", "few"]).toContain(res.verdict);
  });
});
