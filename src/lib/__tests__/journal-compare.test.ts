import { describe, expect, it } from "vitest";
import { compareToBacktest, comparePeriod, marketKey, riskFigures, sameMarket, type RealTrade, type TestTrade } from "../journal-compare";

const H = 3_600_000;
const T0 = Date.UTC(2026, 10, 2, 9);

const real = (id: string, side: "long" | "short", hours: number, r: number | null, market = "EURUSD"): RealTrade => ({
  id,
  side,
  openedAt: T0 + hours * H,
  closedAt: T0 + hours * H + 2 * H,
  r,
  market,
});
const test = (side: "long" | "short", hours: number, r: number | null): TestTrade => ({ side, entryTime: T0 + hours * H, exitTime: T0 + hours * H + 3 * H, r });

describe("compareToBacktest", () => {
  it("pairs trades of the same side within one candle, and keeps the rest apart", () => {
    const c = compareToBacktest(
      [real("a", "long", 0.5, 1.8), real("b", "short", 10, -1), real("c", "long", 30, 2)],
      [test("long", 0, 2), test("short", 10, -1), test("long", 20, 1.5), test("short", 30, 2)],
      H,
    );
    expect(c.matched.map((p) => p.real.id)).toEqual(["a", "b"]);
    expect(c.matched[0].gapR).toBe(-0.2);
    expect(c.matched[0].delayMs).toBe(0.5 * H);
    expect(c.missed.map((t) => t.entryTime)).toEqual([T0 + 20 * H, T0 + 30 * H]);
    expect(c.extra.map((t) => t.id)).toEqual(["c"]);
    expect(c.blocks.matchedReal).toEqual({ count: 2, totalR: 0.8, unknown: 0 });
    expect(c.blocks.matchedTest).toEqual({ count: 2, totalR: 1, unknown: 0 });
    expect(c.blocks.missed.totalR).toBe(3.5);
    expect(c.blocks.extra.totalR).toBe(2);
    expect(c.averageGapR).toBe(-0.1);
  });

  it("does not pair across sides or beyond one candle", () => {
    const c = compareToBacktest([real("a", "long", 0, 1), real("b", "long", 5, 1)], [test("short", 0, 1), test("long", 6.5, 1)], H);
    expect(c.matched).toHaveLength(0);
    expect(c.missed).toHaveLength(2);
    expect(c.extra).toHaveLength(2);
  });

  it("gives each backtest trade to the closest journal trade only", () => {
    const c = compareToBacktest([real("far", "long", 0.9, 1), real("near", "long", 0.1, 1)], [test("long", 0, 1)], H);
    expect(c.matched.map((p) => p.real.id)).toEqual(["near"]);
    expect(c.extra.map((t) => t.id)).toEqual(["far"]);
  });

  it("counts trades without R apart and leaves their gap empty", () => {
    const c = compareToBacktest([real("a", "long", 0, null)], [test("long", 0, 1.2), test("long", 9, null)], H);
    expect(c.matched[0].gapR).toBeNull();
    expect(c.blocks.matchedReal).toEqual({ count: 1, totalR: 0, unknown: 1 });
    expect(c.blocks.missed).toEqual({ count: 1, totalR: 0, unknown: 1 });
    expect(c.averageGapR).toBeNull();
  });
});

describe("riskFigures", () => {
  it("measures the drawdown from the start and from each peak, and the longest losing run", () => {
    expect(riskFigures([-1, -1, 2, 1, -1, -1, -1, 0.5])).toEqual({ trades: 8, totalR: -1.5, expectancy: -0.19, maxDrawdownR: 3, longestLosingStreak: 3 });
    expect(riskFigures([])).toEqual({ trades: 0, totalR: 0, expectancy: null, maxDrawdownR: 0, longestLosingStreak: 0 });
  });
});

describe("comparePeriod", () => {
  it("runs from the day of the first entry to the day of the last exit, in UTC", () => {
    expect(comparePeriod([real("a", "long", 0, 1), real("b", "long", 50, 1)])).toEqual({ startDate: "2026-11-02", endDate: "2026-11-04" });
    expect(comparePeriod([real("a", "long", 0, 1)])).toEqual({ startDate: "2026-11-02", endDate: "2026-11-03" });
    expect(comparePeriod([])).toBeNull();
  });
});

describe("sameMarket", () => {
  it("accepts a broker's suffix and other spellings of the same symbol", () => {
    expect(marketKey("US100.cash")).toBe("US100CASH");
    expect(sameMarket("XAUUSD.r", "XAUUSD")).toBe(true);
    expect(sameMarket("eur/usd", "EURUSD")).toBe(true);
    expect(sameMarket("BTCUSD", "ETHUSDT")).toBe(false);
  });
});
