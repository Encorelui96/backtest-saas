import { describe, expect, it } from "vitest";
import { rankTests, scoreOf } from "../batch-ranking";

const t = (name: string, returnPercent: number, maxDrawdownPercent: number, trades = 100) => ({ name, returnPercent, maxDrawdownPercent, trades });

describe("the ranking of a batch's tests", () => {
  it("puts first what gains the most for the least drawdown, not the biggest gain", () => {
    const ranked = rankTests([t("big gain, deep drawdown", 80, 40), t("smaller gain, shallow drawdown", 30, 5), t("middle", 40, 10)]);
    expect(ranked.map((x) => x.name)).toEqual(["smaller gain, shallow drawdown", "middle", "big gain, deep drawdown"]);
    expect(scoreOf(t("x", 30, 5))).toBe(6);
  });

  it("reads a drawdown whatever its sign, and under 1 % as 1 %", () => {
    expect(scoreOf(t("x", 10, -5))).toBe(2);
    expect(scoreOf(t("x", 10, 0))).toBe(10);
  });

  it("puts losers after winners, the smallest loss first", () => {
    const ranked = rankTests([t("loss -20 with drawdown 25", -20, 25), t("small win", 2, 10), t("loss -5 with drawdown 1", -5, 1)]);
    expect(ranked.map((x) => x.name)).toEqual(["small win", "loss -5 with drawdown 1", "loss -20 with drawdown 25"]);
  });

  it("puts a test with fewer than 30 trades after all the others", () => {
    const ranked = rankTests([t("great but 12 trades", 90, 2, 12), t("modest, 200 trades", 5, 10, 200), t("losing, 80 trades", -3, 8, 80)]);
    expect(ranked.map((x) => x.name)).toEqual(["modest, 200 trades", "losing, 80 trades", "great but 12 trades"]);
  });

  it("leaves the list it is given as it was", () => {
    const tests = [t("a", 1, 1), t("b", 9, 1)];
    rankTests(tests);
    expect(tests.map((x) => x.name)).toEqual(["a", "b"]);
  });
});
