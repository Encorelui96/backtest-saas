import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import { EN } from "../i18n/en";
import { CONFIRM_PROMPT, DESCRIBE_PROMPT, WELCOME, catalog, describeTest, guide, questionCards, setupQuestions } from "../mcp-guide";
import { PLANS } from "../plans";
import { defaultConfig, defaultStrategy, num, operand, type Strategy } from "../strategy/schema";

const fr = translator("fr");

describe("the questions that frame a session", () => {
  it("are six at most, with choices to click, whatever the plan", () => {
    for (const plan of [PLANS.trader, PLANS.advanced, PLANS.pro]) {
      const questions = setupQuestions(plan, fr);
      expect(questions.length).toBeLessThanOrEqual(6);
      for (const q of questions) expect(q.options.length).toBeGreaterThanOrEqual(2);
      expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
    }
  });

  it("offer no more tests than the plan launches in one go", () => {
    const ranges = (plan: (typeof PLANS)["trader"]) => setupQuestions(plan, fr).find((q) => q.id === "tests")!.options;
    expect(ranges(PLANS.trader)).toEqual(["1 à 5", "5 à 10", "10 à 20"]);
    expect(ranges(PLANS.pro)).toEqual(["1 à 5", "5 à 10", "10 à 20", "20 à 30", "30 à 50"]);
  });

  it("come in two cards of three, all six asked, the strategy first", () => {
    for (const plan of [PLANS.trader, PLANS.advanced, PLANS.pro]) {
      const cards = questionCards(setupQuestions(plan, fr));
      expect(cards.map((c) => c.card)).toEqual([1, 2]);
      expect(cards.map((c) => c.questions.map((q) => q.id))).toEqual([
        ["markets", "indicators", "style"],
        ["period", "direction", "tests"],
      ]);
    }
  });

  it("let several markets and several indicators be picked", () => {
    const questions = setupQuestions(PLANS.trader, fr);
    expect(questions.filter((q) => q.multiple).map((q) => q.id)).toEqual(["markets", "indicators"]);
  });
});

describe("what the AI is told at the start", () => {
  it("welcomes, promises nothing runs without a yes, and never says it launches", () => {
    expect(WELCOME).toMatch(/Rien ne se lance sans ton accord/);
    expect(WELCOME).not.toMatch(/je lance/i);
    for (const text of [WELCOME, DESCRIBE_PROMPT, CONFIRM_PROMPT]) expect(EN[text], text).toBeTruthy();
  });

  it("puts the confirmation before the launch, in the steps", () => {
    const g = guide({ plan: PLANS.trader, backtestsLeft: 42 }, "fr");
    expect(g.language).toBe("French");
    expect(g.language_rule).toMatch(/^Speak French only/);
    expect(guide({ plan: PLANS.trader, backtestsLeft: 42 }, "en").say_first).toMatch(/^Backtest Lab is connected/);
    expect(g.account).toEqual({ plan: "Trader", backtests_left_this_month: 42, most_tests_in_one_launch: 20, tests_running_at_the_same_time: 2 });
    const text = g.steps.join("\n");
    expect(text.indexOf("prepare_backtests")).toBeGreaterThan(-1);
    expect(text.indexOf("prepare_backtests")).toBeLessThan(text.indexOf("launch_backtests only after a clear yes"));
    expect(text).toContain(DESCRIBE_PROMPT);
  });

  it("lists only the indicators and timeframes the plan can test", () => {
    const trader = catalog(PLANS.trader, fr);
    expect(trader.indicators).toContain("rsi: RSI");
    expect(trader.indicators.some((i) => i.startsWith("fvg:"))).toBe(false);
    expect(trader.indicators_of_a_higher_plan.some((i) => i.startsWith("fvg:"))).toBe(true);
    expect(catalog(PLANS.pro, fr).indicators_of_a_higher_plan).toEqual([]);
    expect(catalog(PLANS.free, fr).timeframes.map((t) => t.timeframe)).toEqual(["15m", "1h", "4h", "1d"]);
    expect(catalog(PLANS.free, fr).timeframes[0].longest_period_days).toBe(365);
    expect(trader.markets.map((m) => m.symbol)).toEqual(expect.arrayContaining(["BTCUSDT", "XAUUSD", "NAS100"]));
  });
});

describe("a test in plain words", () => {
  const strategy: Strategy = {
    ...defaultStrategy(),
    name: "RSI et tendance",
    symbol: "XAUUSD",
    direction: "both",
    entryLong: [{ conditions: [{ left: operand("rsi", { period: 14 }), op: "crosses_above", right: num(30) }, { left: operand("close"), op: ">", right: operand("sma", { period: 200 }) }] }],
    entryShort: [{ conditions: [{ left: operand("rsi", { period: 14 }), op: "crosses_below", right: num(70) }] }],
    exitLong: [{ conditions: [{ left: operand("rsi", { period: 14 }), op: ">", right: num(70) }] }],
    tradingDays: [1, 2, 3, 4, 5],
  };
  const config = { ...defaultConfig(), startDate: "2025-01-01", endDate: "2025-12-31" };

  it("says what is tested, on what, with which rules, stop, target and costs", () => {
    const d = describeTest(strategy, config, "fr");
    expect(d).toMatchObject({
      name: "RSI et tendance",
      market: "XAUUSD (Or (once en dollars))",
      timeframe: "1h",
      direction: "Les deux",
      period: "2025-01-01 → 2025-12-31",
      stop: "2 × ATR(14)",
      target: "2 R",
      size: "Risque de 1 % du capital par trade (levier max 5)",
      also: ["Jours d'entrée : lun., mar., mer., jeu., ven."],
    });
    expect(d.rules).toEqual({
      buys_when: "RSI(14) croise au-dessus de 30 et Clôture > MM(200)",
      exits_the_buy_when: "RSI(14) > 70",
      sells_short_when: "RSI(14) croise en dessous de 70",
      exits_the_short_when: "au stop ou à l'objectif seulement",
    });
    expect(d.costs).toMatch(/^Frais 0.05 % par ordre/);
  });

  it("leaves out the side a strategy doesn't trade, and speaks English when asked", () => {
    const d = describeTest({ ...strategy, direction: "long" }, config, "en");
    expect(Object.keys(d.rules)).toEqual(["buys_when", "exits_the_buy_when"]);
    expect(d.direction).toBe("Long only");
    expect(d.rules.buys_when).toBe("RSI(14) crosses above 30 and Close > SMA(200)");
    expect(d.size).toBe("Risk of 1% of capital per trade (max leverage 5)");
  });
});
