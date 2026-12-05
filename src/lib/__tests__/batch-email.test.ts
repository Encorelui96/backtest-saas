import { describe, expect, it } from "vitest";
import { batchEmail, summarizeBatch } from "../batch-email";

const SITE = "https://backtestlab.fr";

const finished = (name: string, symbol: string, ret: number, dd: number, trades = 100, id = name) => ({
  strategy: { name, symbol, interval: "1h" },
  error: null,
  result: { backtest_id: `bt-${id}`, results: { totalReturnPercent: ret, maxDrawdownPercent: dd, trades }, costs: { totalCosts: 42 } },
});

describe("what a batch's e-mail reads of its tests", () => {
  it("counts the finished, the failed and those that never started, with why", () => {
    const s = summarizeBatch([
      finished("A", "BTCUSDT", 10, 5),
      { strategy: { name: "B", symbol: "XAUUSD", interval: "1h" }, error: "Pas de données sur cette période.", result: null },
      { strategy: { name: "C", symbol: "NAS100", interval: "1h" }, error: "Non lancé : quota", skipped: "Tu as utilisé tes 150 backtests du mois.", result: null },
    ]);
    expect(s.total).toBe(3);
    expect(s.done.map((l) => [l.name, l.backtestId, l.returnPercent, l.maxDrawdownPercent, l.trades])).toEqual([["A", "bt-A", 10, 5, 100]]);
    expect(s.failed).toEqual([{ n: 2, name: "B", market: "XAUUSD", timeframe: "1h", error: "Pas de données sur cette période." }]);
    expect(s.notLaunched).toBe(1);
    expect(s.notLaunchedReason).toBe("Tu as utilisé tes 150 backtests du mois.");
  });
});

describe("the e-mail at the end of a batch", () => {
  const twelve = Array.from({ length: 12 }, (_, i) => finished(`S${i + 1}`, "BTCUSDT", i + 1, 10));

  it("shows the 10 best by return ÷ drawdown, links each report and the batch's page", () => {
    const e = batchEmail(summarizeBatch(twelve), "plan9", "fr", SITE);
    expect(e.subject).toBe("Ton lot de 12 backtests est terminé");
    expect(e.html).toContain("Les 10 meilleurs, classés par rendement ÷ baisse max.");
    // S12 (+12 %) first, S3 last of the ten; S2 and S1 left out.
    expect(e.text.indexOf("1. S12")).toBeGreaterThan(-1);
    expect(e.text).toContain("10. S3 ");
    expect(e.text).not.toContain(". S2 ");
    expect(e.html).toContain(`${SITE}/backtests/bt-S12`);
    expect(e.html).toContain(`${SITE}/lots/plan9`);
    expect(e.html).toContain(`${SITE}/compte#emails`);
    expect(e.text).toContain("Tests terminés : 12 sur 12");
    // A service e-mail: the disclaimer, no offer or price.
    expect(e.text).toContain("n'est pas un conseil en investissement");
    expect(e.html).not.toMatch(/€|NOEL|tarifs/);
  });

  it("speaks the batch's language, and says a single test the singular way", () => {
    const e = batchEmail(summarizeBatch([finished("A", "EURUSD", -2, 4)]), "p1", "en", SITE);
    expect(e.subject).toBe("Your batch of 1 backtest is done");
    expect(e.html).toContain(`${SITE}/en/lots/p1`);
    expect(e.text).toContain("The ranking, by return ÷ max drawdown.");
  });

  it("flags a test with few trades, says what didn't run, and escapes names", () => {
    const e = batchEmail(
      summarizeBatch([
        finished("<b>RSI</b>", "BTCUSDT", 5, 2, 12, "x"),
        { strategy: { name: "C", symbol: "NAS100", interval: "1h" }, error: "Non lancé", skipped: "Tu as utilisé tes 150 backtests du mois.", result: null },
      ]),
      "p2",
      "fr",
      SITE,
    );
    expect(e.html).toContain("&lt;b&gt;RSI&lt;/b&gt;");
    expect(e.html).not.toContain("<b>RSI</b>");
    expect(e.html).toContain("peu de trades");
    expect(e.text).toContain("Moins de 30 trades");
    expect(e.text).toContain("Non lancés : 1");
    expect(e.text).toContain("Tu as utilisé tes 150 backtests du mois.");
  });

  it("still leaves when no test went through", () => {
    const e = batchEmail(summarizeBatch([{ strategy: { name: "B", symbol: "XAUUSD", interval: "1h" }, error: "boom", result: null }]), "p3", "fr", SITE);
    expect(e.text).toContain("Aucun test n'est allé au bout.");
    expect(e.text).toContain("En échec : 1");
  });
});
