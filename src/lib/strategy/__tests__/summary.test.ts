import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n";
import { defaultConfig, defaultStrategy, num, operand, type Strategy } from "../schema";
import { strategySummary, summaryText, ruleText } from "../summary";
import { TEMPLATES } from "../templates";

const rsi2 = TEMPLATES.find((t) => t.id === "rsi2-swing")!.strategy;
const value = (lines: { label: string; value: string }[], label: string) => lines.find((l) => l.label === label)?.value;

describe("strategy summary", () => {
  it("writes the entry and exit rules out, one condition per line", () => {
    const s = strategySummary(rsi2, null, null);
    expect(s.entries).toHaveLength(1);
    expect(s.entries[0].title).toBe("Acheter quand");
    expect(s.entries[0].groups).toEqual([["RSI(2) < 10", "Clôture > MM(200)"]]);
    expect(s.exitRules[0].groups).toEqual([["Clôture > MM(5)"]]);
    expect(value(s.exits, "Stop")).toBe("à 3 × ATR(14) du prix d'entrée");
    expect(value(s.exits, "Objectif")).toBe("aucun");
    expect(value(s.exits, "Durée max")).toBe("10 bougies, puis sortie");
  });

  it("shows only the sides the strategy trades", () => {
    const both = strategySummary({ ...rsi2, direction: "both" }, null, null);
    expect(both.entries.map((e) => e.title)).toEqual(["Acheter quand", "Vendre à découvert quand"]);
    expect(both.entries[1].groups).toEqual([]);
    const short = strategySummary({ ...rsi2, direction: "short" }, null, null);
    expect(short.entries.map((e) => e.title)).toEqual(["Vendre à découvert quand"]);
    expect(short.exitRules).toEqual([]);
  });

  it("joins conditions with « et » and groups with « ou »", () => {
    const s: Strategy = {
      ...defaultStrategy(),
      entryLong: [
        { conditions: [{ left: operand("rsi", { period: 14 }), op: "<", right: num(30) }, { left: operand("close"), op: "crosses_above", right: operand("ema", { period: 50 }) }] },
        { conditions: [{ left: operand("adx", { period: 14 }), op: ">", right: num(25) }] },
      ],
    };
    const rule = strategySummary(s, null, null).entries[0];
    expect(ruleText(rule)).toBe("RSI(14) < 30 et Clôture croise au-dessus de MME(50), ou ADX(14) > 25");
  });

  it("lists hours and days only when they limit entries", () => {
    expect(strategySummary(defaultStrategy(), null, null).filters).toEqual([]);
    const s = strategySummary({ ...defaultStrategy(), tradingWindow: { start: "09:00", end: "11:30" }, tradingDays: [5, 1, 3] }, null, null);
    expect(value(s.filters, "Heures d'entrée")).toBe("entre 09:00 et 11:30");
    expect(value(s.filters, "Jours d'entrée")).toBe("Lun, Mer, Ven");
  });

  it("sizes by risk with a stop and by position size without one", () => {
    const withStop = strategySummary({ ...defaultStrategy(), stop: { type: "percent", value: 2, atrPeriod: null }, riskPerTradePercent: 1 }, null, null);
    expect(value(withStop.sizing, "Risque par trade")).toBe("1 % du capital, perdu si le stop est touché");
    const noStop = strategySummary({ ...defaultStrategy(), stop: { type: "none", value: null, atrPeriod: null }, positionSizePercent: 50 }, null, null);
    expect(value(noStop.sizing, "Taille de position")).toBe("50 % du capital");
    expect(value(noStop.exits, "Stop")).toMatch(/^aucun/);
  });

  it("adds the test's own costs and period", () => {
    const config = { ...defaultConfig(), initialCapital: 10000, feePercent: 0.04, spreadPercent: 0, slippagePercent: 0.01, fundingPercentPer8h: 0 };
    const s = strategySummary(defaultStrategy(), config, { from: Date.UTC(2024, 0, 1), to: Date.UTC(2025, 0, 1) });
    expect(value(s.test, "Période")).toBe("2024-01-01 → 2025-01-01");
    expect(value(s.test, "Frais")).toBe("0.04 % par côté");
    expect(value(s.test, "Glissement")).toBe("0.01 %");
    expect(value(s.test, "Spread")).toBeUndefined();
  });

  it("reads in English on English pages", () => {
    const t = translator("en");
    const s = strategySummary(rsi2, null, null, { t });
    expect(s.entries[0].title).toBe("Buy when");
    expect(value(s.exits, "Max duration")).toBe("10 candles, then exit");
  });

  it("gives a text to paste in notes", () => {
    const text = summaryText(rsi2.name, rsi2.description, strategySummary(rsi2, null, null));
    expect(text.split("\n")[0]).toBe("Rebond RSI(2) en tendance");
    expect(text).toContain("- Acheter quand : RSI(2) < 10 et Clôture > MM(200)");
    expect(text).toContain("- Sortir d'un achat quand : Clôture > MM(5)");
    expect(text).not.toContain("Conditions du test");
  });
});
